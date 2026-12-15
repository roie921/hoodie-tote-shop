-- Run after the existing shop upgrade or scripts 01-04 and 06-08.
-- The migration runner supplies the transaction.
set local lock_timeout = '5s';
create extension if not exists pg_cron;
create schema if not exists ag_private;
revoke all on schema ag_private from public, anon, authenticated;
grant usage on schema ag_private to authenticated;

-- Only rename the original samples. Preserve custom labels, product URLs and order snapshots.
update public.categories set name='Малгайтай цамц' where slug='hoodie' and name='Худи';
update public.products p set
  name=v.new_mn,
  name_en=case when p.name_en=v.old_en then v.new_en else p.name_en end,
  description=replace(p.description,'худи','малгайтай цамц')
from (values
 ('classic-hoodie','Классик худи','Малгайтай цамц','Classic hoodie','Hoodie'),
 ('classic-t-shirt','Классик футболк','Футболк','Classic T-shirt','T-shirt'),
 ('classic-polo','Классик поло цамц','Поло цамц','Classic polo','Polo shirt'),
 ('oversize-hoodie','Оверсайз худи','Сул загварын малгайтай цамц','Oversized hoodie','Oversized hoodie')
) v(slug,old_mn,new_mn,old_en,new_en)
where p.slug=v.slug and p.name=v.old_mn;

-- Set the default separately so old orders do not expire retroactively.
alter table public.orders
  add column expires_at timestamptz,
  add column cancelled_at timestamptz,
  add column cancel_reason text check(cancel_reason in ('customer','admin','timeout')),
  add column shipped_at timestamptz,
  add column completed_at timestamptz,
  drop constraint orders_status_check,
  add constraint orders_status_check check(status in ('pending','processing','shipped','completed','cancelled'));
alter table public.orders alter column expires_at set default (now() + interval '20 minutes');
create index orders_pending_deadline on public.orders(expires_at)
  where status='pending' and paid_at is null and expires_at is not null;
create index designs_user_latest on public.custom_designs(user_id,updated_at desc);
-- Order artwork remains available to production staff. Drafts are owner-only.
create policy ag_drafts_owner_only on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'custom-designs' or split_part(name,'/',2) <> 'drafts'
         or (storage.foldername(name))[1] = (select auth.uid())::text);
revoke update on public.orders from public, anon, authenticated;
revoke update(status) on public.orders from public, anon, authenticated;

-- All paths (customer, admin, cron, settlement) take the same row lock on orders.
-- Do not update payments here: the settlement transaction locks the invoice first.
create function ag_private.check_transition() returns trigger
language plpgsql set search_path='' as $$
declare item record;
begin
  if old.status='pending' and new.status='cancelled' then
    if old.paid_at is not null or new.paid_at is not null or exists (
      select from public.payments p where p.order_id=old.id and (p.status='paid' or p.paid_at is not null)
    ) then raise exception 'Order already paid'; end if;
    new.cancelled_at:=clock_timestamp();
    if old.expires_at<=new.cancelled_at then new.cancel_reason:='timeout'; end if;
    -- An order may have several designs using the same variant.
    for item in
      select variant_id, sum(quantity)::integer as units from public.order_items
      where order_id=old.id and variant_id is not null group by variant_id order by variant_id
    loop
      update public.product_variants set stock_quantity=stock_quantity+item.units where id=item.variant_id;
    end loop;
  elsif old.status='pending' and new.status='processing' and new.paid_at is not null then
    if old.expires_at<=clock_timestamp() then raise exception 'Order expired'; end if;
  elsif old.status='processing' and new.status='shipped' then
    new.shipped_at:=clock_timestamp();
  elsif old.status='shipped' and new.status='completed' then
    new.completed_at:=clock_timestamp();
  else
    raise exception 'Invalid order transition';
  end if;
  return new;
end;
$$;
revoke all on function ag_private.check_transition() from public,anon,authenticated;
create trigger ag_order_transition before update of status on public.orders
  for each row when (old.status is distinct from new.status)
  execute function ag_private.check_transition();

-- Reject even an older server trying to reserve an invoice after cancellation or expiry.
create function ag_private.check_invoice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.orders where id=new.order_id and status='pending' and paid_at is null
    and (expires_at is null or expires_at>clock_timestamp()) for share;
  if not found then raise exception 'Order no longer payable'; end if;
  return new;
end;
$$;
revoke all on function ag_private.check_invoice() from public,anon,authenticated;
create trigger ag_invoice_guard before insert or update of status on public.payments
  for each row when (new.status in ('creating','pending')) execute function ag_private.check_invoice();

-- Only the owner can request cancellation, or an admin acting on the order.
-- Shipping transitions are admin-only. Payment remains exclusive to settle_payment.
create function ag_private.change_order_status(order_key uuid, next_status text)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); manager boolean:=public.is_admin();
begin
  if actor is null then raise exception 'Sign in required'; end if;
  if next_status='cancelled' then
    update public.orders set status='cancelled',
      cancel_reason=case when user_id=actor then 'customer' else 'admin' end
      where id=order_key and (user_id=actor or manager) and status='pending' and paid_at is null;
  elsif manager and next_status in ('shipped','completed') then
    update public.orders set status=next_status
      where id=order_key and ((next_status='shipped' and status='processing')
                        or (next_status='completed' and status='shipped'));
  else
    return false;
  end if;
  return found;
end;
$$;
revoke all on function ag_private.change_order_status(uuid,text) from public,anon,authenticated;
grant execute on function ag_private.change_order_status(uuid,text) to authenticated;

create function public.change_order_status(order_key uuid, next_status text)
returns boolean language sql security invoker set search_path='' as $$
  select ag_private.change_order_status(order_key,next_status);
$$;
revoke all on function public.change_order_status(uuid,text) from public,anon,authenticated;
grant execute on function public.change_order_status(uuid,text) to authenticated;

create function ag_private.expire_orders() returns integer
language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
  with due as (
    select o.id from public.orders o
    where o.status='pending' and o.paid_at is null and o.expires_at<=now()
      and not exists (select from public.payments p where p.order_id=o.id and (p.status='paid' or p.paid_at is not null))
    order by o.expires_at,o.id limit 100 for update of o skip locked
  )
  update public.orders o set status='cancelled',cancel_reason='timeout'
    from due where o.id=due.id and o.status='pending' and o.paid_at is null;
  get diagnostics affected=row_count;
  return affected;
end;
$$;
revoke all on function ag_private.expire_orders() from public,anon,authenticated;
select cron.schedule('ag-expire-orders','10 seconds','select ag_private.expire_orders()');
notify pgrst, 'reload schema';
