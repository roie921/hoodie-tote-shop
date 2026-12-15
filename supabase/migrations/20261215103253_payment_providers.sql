-- Existing invoices were all issued through the original gateway.
set local lock_timeout = '5s';
alter table public.payments
  add column provider text not null default 'botxon' check (provider in ('qpay','botxon')),
  add column sandbox boolean not null default false,
  add column checkout_data jsonb,
  add column callback_at timestamptz,
  add column if not exists payment_id text,
  add column review_at timestamptz,
  add constraint qpay_paid_receipt check (
    provider <> 'qpay' or status <> 'paid' or (not sandbox and payment_id is not null)
  );
-- One QPay transaction cannot settle a second order, including after cancellation.
create unique index payments_qpay_receipt on public.payments(sandbox,payment_id)
  where provider='qpay' and payment_id is not null;

-- Keep the existing settlement and order lifecycle checks in the same transaction.
-- Late receipts are retained for manual review without resurrecting a cancelled order.
create function public.settle_qpay_payment(
  payment_key uuid, invoice text, expected_order uuid, receipt text,
  paid_amount integer, paid_currency text
) returns text language plpgsql security invoker set search_path='' as $$
declare p public.payments;
begin
  select * into p from public.payments where id=payment_key for update;
  if not found or p.provider<>'qpay' or p.sandbox or invoice is null
     or p.invoice_id is distinct from invoice or expected_order is null
     or coalesce(p.order_id,p.cancelled_order_id) is distinct from expected_order
     or p.amount is distinct from paid_amount or paid_currency is distinct from 'MNT'
     or p.currency is distinct from paid_currency or nullif(btrim(receipt),'') is null
     or (p.payment_id is not null and p.payment_id<>receipt)
  then raise exception 'QPay receipt mismatch'; end if;
  if p.status='paid' then return 'paid'; end if;
  if p.review_at is not null then return 'review'; end if;
  if p.status<>'pending' then raise exception 'Invoice not pending'; end if;
  update public.payments set payment_id=receipt where id=p.id;
  if p.order_id is null or exists (
    select from public.orders where id=p.order_id and expires_at<=clock_timestamp()
  ) then
    update public.payments set review_at=clock_timestamp() where id=p.id;
    return 'review';
  end if;
  perform public.settle_payment(invoice,expected_order,paid_amount,paid_currency);
  return 'paid';
end;
$$;
revoke all on function public.settle_qpay_payment(uuid,text,uuid,text,integer,text)
  from public,anon,authenticated;
grant execute on function public.settle_qpay_payment(uuid,text,uuid,text,integer,text)
  to service_role;
notify pgrst,'reload schema';
