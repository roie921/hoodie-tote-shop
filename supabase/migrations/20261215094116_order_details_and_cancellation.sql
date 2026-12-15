-- Apply once after order_lifecycle. The migration runner supplies the transaction.
set local lock_timeout='5s';

-- Keep only a retry fingerprint so resubmitting an old checkout cannot reserve stock again.
create table ag_private.closed_requests (fingerprint bytea primary key);
alter table ag_private.closed_requests enable row level security;
revoke all on ag_private.closed_requests from public,anon,authenticated;

-- Preserve invoice references for reconciliation even when an unpaid order is removed.
-- A payment can be detached only if it has never been paid.
alter table public.payments
  add column cancelled_order_id uuid,
  alter column order_id drop not null,
  add constraint payment_order_reference check (
    (order_id is not null and cancelled_order_id is null) or
    (order_id is null and cancelled_order_id is not null and status<>'paid' and paid_at is null)
  );

-- Preserve variant information for older snapshots while their order lines still exist.
update public.custom_designs d set design_json=d.design_json || jsonb_build_object(
  'category',c.slug,'color',v.color_key,'size',i.size)
from public.order_items i join public.orders o on o.id=i.order_id
join public.product_variants v on v.id=i.variant_id
join public.products p on p.id=v.product_id join public.categories c on c.id=p.category_id
where d.id=i.custom_design_id and d.user_id=o.user_id and d.product_id=p.id
  and d.design_json->>'format'='png' and not (d.design_json ? 'color');

create function ag_private.place_order(request_key uuid,recipient text,contact text,details text,lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 buyer uuid:=auth.uid(); result uuid; line jsonb; product uuid; design uuid;
 file_name text; prefix text; current_price integer; product_color text; product_size text; product_category text;
begin
 if buyer is null or request_key is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||request_key::text,0));
 select id into result from public.orders where user_id=buyer and request_id=request_key;
 if found then return result; end if;
 if exists (select from ag_private.closed_requests where fingerprint=sha256(convert_to(buyer::text||request_key::text,'UTF8')))
 then raise exception 'Checkout cancelled'; end if;
 if coalesce(length(trim(recipient)),0) not between 1 and 100 or coalesce(contact,'') !~ '^[+]?[0-9]{8,15}$'
 or length(coalesce(details,''))>500 or coalesce(jsonb_array_length(lines),0) not between 1 and 50
 then raise exception 'Invalid checkout'; end if;
 insert into public.orders(user_id,request_id,recipient_name,phone,address,note)
 values(buyer,request_key,trim(recipient),contact,'',nullif(trim(details),'')) returning id into result;
 prefix:=buyer::text||'/orders/'||request_key::text||'/';
 for line in select value from jsonb_array_elements(lines) order by value->>'variant_id' loop
   select p.id,p.price,v.color_key,v.size,c.slug
     into product,current_price,product_color,product_size,product_category from public.product_variants v
   join public.products p on v.product_id=p.id join public.categories c on c.id=p.category_id
   where v.id=(line->>'variant_id')::uuid and v.is_active and p.is_active and c.is_active
   for share of p,c;
   if not found or current_price is distinct from (line->>'price')::integer then raise exception 'Catalog changed'; end if;
   design:=null;
   if line->>'front' is not null or line->>'back' is not null then
     foreach file_name in array array[line->>'front',line->>'back'] loop
       if file_name is not null and (left(file_name,length(prefix))<>prefix or
         substr(file_name,length(prefix)+1) !~ '^[a-f0-9-]+-(front|back)[.]png$' or
         not exists(select from storage.objects where bucket_id='custom-designs' and name=file_name))
       then raise exception 'Invalid artwork'; end if;
     end loop;
     insert into public.custom_designs(user_id,product_id,design_json,front_image_path,back_image_path)
     values(buyer,product,jsonb_build_object('format','png','width',600,'height',700,
       'color',product_color,'size',product_size,'category',product_category),line->>'front',line->>'back') returning id into design;
   end if;
   -- Existing triggers lock the variant, check stock, snapshot price and recalculate total.
   insert into public.order_items(order_id,variant_id,quantity,custom_design_id)
   values(result,(line->>'variant_id')::uuid,(line->>'quantity')::integer,design);
 end loop;
 return result;
end; $$;
revoke all on function ag_private.place_order(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function ag_private.place_order(uuid,text,text,text,jsonb) to authenticated;

-- Keep the named parameter for clients already deployed. It now carries optional order notes.
create or replace function public.place_order(request_key uuid,recipient text,contact text,delivery text,lines jsonb)
returns uuid language sql security invoker set search_path='' as $$
 select ag_private.place_order(request_key,recipient,contact,delivery,lines);
$$;
revoke all on function public.place_order(uuid,text,text,text,jsonb) from public,anon;
grant execute on function public.place_order(uuid,text,text,text,jsonb) to authenticated;

-- Fulfilment now moves directly from processing to completed. Older shipped rows can finish.
create or replace function ag_private.check_transition() returns trigger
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
  elsif old.status in ('processing','shipped') and new.status='completed' then
    new.completed_at:=clock_timestamp();
  else
    raise exception 'Invalid order transition';
  end if;
  return new;
end;
$$;
revoke all on function ag_private.check_transition() from public,anon,authenticated;

create or replace function ag_private.change_order_status(order_key uuid, next_status text)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); manager boolean:=public.is_admin();
begin
  if actor is null then raise exception 'Sign in required'; end if;
  if next_status='cancelled' then
    update public.orders set status='cancelled',
      cancel_reason=case when user_id=actor then 'customer' else 'admin' end
      where id=order_key and (user_id=actor or manager) and status='pending' and paid_at is null;
  elsif manager and next_status='completed' then
    update public.orders set status='completed' where id=order_key and status in ('processing','shipped');
  else
    return false;
  end if;
  return found;
end;
$$;
revoke all on function ag_private.change_order_status(uuid,text) from public,anon,authenticated;
grant execute on function ag_private.change_order_status(uuid,text) to authenticated;

-- The pre-existing BEFORE trigger returns stock exactly once for a real transition.
-- This AFTER trigger runs for both the customer/admin RPC and the scheduled expiry job.
create function ag_private.remove_cancelled_order() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  -- Settlement locks invoices first. Abort and retry instead of waiting for a locked receipt.
  perform 1 from public.payments where order_id=new.id for update nowait;
  if new.paid_at is not null or exists (
    select from public.payments where order_id=new.id and (paid_at is not null or status='paid')
  ) then raise exception 'Order already paid'; end if;
  if new.request_id is not null then
    insert into ag_private.closed_requests(fingerprint)
      values(sha256(convert_to(new.user_id::text||new.request_id::text,'UTF8'))) on conflict do nothing;
  end if;
  update public.payments set cancelled_order_id=order_id,order_id=null where order_id=new.id;
  -- order_items cascade. Artwork and custom_designs remain owned by the customer.
  delete from public.orders where id=new.id and status='cancelled' and paid_at is null;
  return null;
end;
$$;
revoke all on function ag_private.remove_cancelled_order() from public,anon,authenticated;
create trigger ag_remove_cancelled_order after update of status on public.orders
  for each row when (new.status='cancelled') execute function ag_private.remove_cancelled_order();

-- Purge only already-cancelled unpaid orders. The stock trigger skips unchanged statuses.
update public.orders o set status='cancelled'
where status='cancelled' and paid_at is null and not exists (
  select from public.payments p where p.order_id=o.id and (p.status='paid' or p.paid_at is not null)
);
notify pgrst,'reload schema';
