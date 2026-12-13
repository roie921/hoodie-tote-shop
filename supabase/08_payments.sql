begin;
create table public.payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete restrict,
 amount integer not null check(amount>0),
 currency text not null default 'MNT' check(currency='MNT'),
 invoice_id text unique,
 checkout_url text,
 status text not null default 'creating' check(status in ('creating','pending','paid','failed')),
 paid_at timestamptz,
 created_at timestamptz not null default now()
);
create index payments_order_idx on public.payments(order_id);
create unique index payments_one_live on public.payments(order_id) where status<>'failed';
alter table public.payments enable row level security;
revoke all on public.payments from anon,authenticated;
grant select on public.payments to authenticated;
grant select,insert,update on public.payments to service_role;
grant select on public.orders to service_role;
create policy payment_read on public.payments for select to authenticated using (
 exists(select from public.orders o where o.id=order_id and (o.user_id=auth.uid() or public.is_admin()))
);

create function public.settle_payment(invoice text,expected_order uuid,paid_amount integer,paid_currency text)
returns boolean language plpgsql security definer set search_path='' as $$
declare payment public.payments; purchase public.orders;
begin
 select * into payment from public.payments where invoice_id=invoice for update;
 if not found or payment.order_id is distinct from expected_order or payment.amount is distinct from paid_amount
 or payment.currency is distinct from paid_currency then raise exception 'Invoice mismatch'; end if;
 if payment.status='paid' then return false; end if;
 select * into purchase from public.orders where id=payment.order_id for update;
 if payment.status<>'pending' or purchase.status<>'pending' or purchase.request_id is null
 or purchase.total_price<>payment.amount or purchase.paid_at is not null then raise exception 'Order mismatch'; end if;
 update public.orders set status='processing',paid_at=now() where id=payment.order_id;
 update public.payments set status='paid',paid_at=now() where id=payment.id;
 return true;
end; $$;
revoke all on function public.settle_payment(text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.settle_payment(text,uuid,integer,text) to service_role;
commit;
