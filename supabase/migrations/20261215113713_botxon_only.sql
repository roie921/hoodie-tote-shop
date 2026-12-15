-- Remove the old direct merchant integration. Keep all Botxon payment records.
set local lock_timeout = '5s';
drop function if exists public.settle_qpay_payment(uuid,text,uuid,text,integer,text);
drop index if exists public.payments_qpay_receipt;
alter table public.payments
  drop constraint if exists qpay_paid_receipt,
  drop constraint if exists payments_provider_check,
  -- Previous deployments explicitly write sandbox=false until the site is republished.
  add constraint payments_botxon_only check (provider='botxon' and not sandbox);
notify pgrst,'reload schema';
