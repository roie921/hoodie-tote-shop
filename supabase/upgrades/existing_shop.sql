-- One-time upgrade for AG 01-03 with an existing payments table (numeric amount, payment_id).
-- Includes the private Storage setup from 04, even if previously installed in part.
-- Back up first. Run this entire file together, INSTEAD OF scripts 06, 07 and 08.
-- Review the sample products and new variant quantities below before running.
begin;
set local lock_timeout = '5s';

do $preflight$
begin
 if to_regclass('public.payments') is null then
   raise exception 'No existing payments table. Use the regular 06-08 installation path.';
 end if;
 if exists (
   select from information_schema.columns where table_schema='public' and
    ((table_name='orders' and column_name in ('request_id','paid_at'))
     or (table_name='payments' and column_name in ('currency','checkout_url'))
     or (table_name in ('categories','products') and column_name='name_en'))
 ) then
   raise exception 'AG upgrade already applied or partially applied. Check the schema before proceeding.';
 end if;
 -- Trigger types: row-level BEFORE INSERT (7) and AFTER INSERT (5).
 if exists (
   select from (values
     ('public.orders'::regclass,'public.reset_new_order()'::regprocedure,7),
     ('public.order_items'::regclass,'public.set_order_item_details()'::regprocedure,7),
     ('public.order_items'::regclass,'public.recalculate_order_total()'::regprocedure,5)
   ) required(rel,fn,kind)
   where not exists (select from pg_trigger where tgrelid=rel and tgfoid=fn
                     and tgenabled in ('O','A') and tgtype=kind)
 ) then
   raise exception 'Check 01_schema.sql. An order, stock or total trigger is missing or disabled.';
 end if;
 if exists (select from public.payments where invoice_id is not null group by invoice_id having count(*)>1) then
   raise exception 'Duplicate invoice IDs. Review existing payments before upgrading.';
 end if;
 if exists (select from public.payments where status<>'failed' group by order_id having count(*)>1) then
   raise exception 'Multiple non-failed payments for one order. Review payment history before upgrading.';
 end if;
end;
$preflight$;

-- 04_storage.sql
-- Install only missing Storage resources. Keep existing files and bucket settings.
do $storage$
declare
  existing_policies text[];
begin
  if not (select relrowsecurity from pg_class where oid='storage.objects'::regclass) then
    raise exception 'RLS is disabled on storage.objects. Check Storage policies before continuing.';
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('custom-designs', 'custom-designs', false, 5242880, array['image/png', 'image/jpeg'])
  on conflict (id) do nothing;
  if not exists (select from storage.buckets where id='custom-designs' and public is false) then
    raise exception 'custom-designs already exists and is not private. Review its public links in Storage before making it private.';
  end if;

  select array(select policyname::text from pg_policies
    where schemaname='storage' and tablename='objects')
    into existing_policies;

  if not ('custom_designs_files_select_own' = any(existing_policies)) then
    create policy "custom_designs_files_select_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_insert_own' = any(existing_policies)) then
    create policy "custom_designs_files_insert_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_update_own' = any(existing_policies)) then
    create policy "custom_designs_files_update_own" on storage.objects
      for update to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_delete_own' = any(existing_policies)) then
    create policy "custom_designs_files_delete_own" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'custom-designs'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;

  if not ('custom_designs_files_select_admin' = any(existing_policies)) then
    create policy "custom_designs_files_select_admin" on storage.objects
      for select to authenticated
      using (bucket_id = 'custom-designs' and public.is_admin());
  end if;

  if not exists (select from pg_policies where schemaname='storage' and tablename='objects'
    and policyname='custom_designs_files_insert_own' and cmd in ('INSERT','ALL')
    and permissive='PERMISSIVE' and 'authenticated'=any(roles)) then
    raise exception 'Review the existing custom_designs_files_insert_own Storage policy. Expected an authenticated INSERT policy.';
  end if;
end;
$storage$;

-- Scope any older broad Storage policies to the same ownership rules as 04.
-- These restrictions leave other buckets alone. Admins can read order artwork.
create policy ag_designs_no_guest on storage.objects as restrictive for all to anon
 using (bucket_id<>'custom-designs');
create policy ag_designs_read_scope on storage.objects as restrictive for select to authenticated
 using (bucket_id<>'custom-designs' or (storage.foldername(name))[1]=(select auth.uid())::text
        or public.is_admin());
create policy ag_designs_insert_scope on storage.objects as restrictive for insert to authenticated
 with check (bucket_id<>'custom-designs' or (storage.foldername(name))[1]=(select auth.uid())::text);
create policy ag_designs_update_scope on storage.objects as restrictive for update to authenticated
 using (bucket_id<>'custom-designs' or (storage.foldername(name))[1]=(select auth.uid())::text);
create policy ag_designs_delete_scope on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'custom-designs' or (storage.foldername(name))[1]=(select auth.uid())::text);

-- 06_catalog.sql
alter table public.categories add column name_en text;
alter table public.products add column name_en text, add column description_en text;
insert into public.categories(slug,name,name_en) values
 ('t-shirt','Футболк','T-shirts'),('polo','Поло цамц','Polo shirts')
 on conflict(slug) do nothing;
update public.categories set name_en=case slug when 'hoodie' then 'Hoodies' when 'tote' then 'Tote bags' end
where slug in ('hoodie','tote') and name_en is null;

-- Sample products. Review translations, stock and prices before publishing.
insert into public.products(slug,category_id,name,name_en,price,description,description_en)
select v.slug,c.id,v.mn,v.en,v.price,v.body,v.body_en
from (values
 ('classic-hoodie', 'hoodie', 'Классик худи', 'Classic hoodie', 89000, 'Зөөлөн хөвөн даавуун худи. Урд талдаа халаастай.', 'Soft cotton hoodie with a front pouch pocket.'),
 ('classic-t-shirt', 't-shirt', 'Классик футболк', 'Classic T-shirt', 35000, 'Дугуй захтай, өдөр тутмын хөвөн футболк.', 'Everyday cotton tee with a classic crew neck.'),
 ('classic-polo', 'polo', 'Классик поло цамц', 'Classic polo', 55000, 'Товчтой зах, богино ханцуйтай поло цамц.', 'Short sleeves with a button placket and soft collar.'),
 ('canvas-tote', 'tote', 'Даавуун цүнх', 'Canvas tote', 25000, 'Өдөр тутам хэрэглэх урт бариултай цүнх.', 'Sturdy everyday canvas tote with long handles.'),
 ('oversize-hoodie', 'hoodie', 'Оверсайз худи', 'Oversized hoodie', 99000, 'Сул, чөлөөтэй загвартай худи.', 'Relaxed fit hoodie with extra room for layering.'),
 ('oversize-t-shirt', 't-shirt', 'Оверсайз футболк', 'Oversized T-shirt', 42000, 'Өргөн мөртэй, сул загварын футболк.', 'Roomy T-shirt with relaxed shoulders.'),
 ('team-polo', 'polo', 'Багийн поло цамц', 'Team polo', 62000, 'Байгууллага, хамт олны логог хэвлэхэд тохиромжтой.', 'A team polo for staff and event logos.'),
 ('large-tote', 'tote', 'Том даавуун цүнх', 'Large tote', 32000, 'Ном, компьютер багтах өргөн загвар.', 'Roomy tote for books and a laptop.')
) v(slug,kind,mn,en,price,body,body_en)
join public.categories c on c.slug=v.kind
on conflict(slug) do update set name_en=excluded.name_en,description_en=excluded.description_en
where products.name=excluded.name;

insert into public.product_variants(product_id,color_key,color_name,color_hex,size,stock_quantity,sort_order)
select p.id,v.key,v.name,v.hex,s.size,20,v.pos
from (values
 ('hoodie', 'black', 'Хар', '#202120', 0),
 ('hoodie', 'green', 'Ойн ногоон', '#18392b', 1),
 ('hoodie', 'white', 'Цагаан', '#f4f4f2', 2),
 ('hoodie', 'gray', 'Саарал', '#aaa6a1', 3),
 ('hoodie', 'beige', 'Шаргал', '#e2d6c2', 4),
 ('t-shirt', 'white', 'Цагаан', '#f4f4f2', 0),
 ('t-shirt', 'black', 'Хар', '#202120', 1),
 ('t-shirt', 'green', 'Ойн ногоон', '#18392b', 2),
 ('polo', 'green', 'Ойн ногоон', '#18392b', 0),
 ('polo', 'black', 'Хар', '#202120', 1),
 ('polo', 'white', 'Цагаан', '#f4f4f2', 2),
 ('tote', 'natural', 'Байгалийн өнгө', '#ead4b8', 0),
 ('tote', 'burgundy', 'Хүрэн улаан', '#640f28', 1),
 ('tote', 'gray', 'Саарал', '#aaa6a1', 2),
 ('tote', 'black', 'Хар', '#202120', 3)
) v(kind,key,name,hex,pos)
join public.categories c on c.slug=v.kind
join public.products p on p.category_id=c.id
cross join lateral unnest(case when c.slug='tote' then array[null::text] else array['S','M','L','XL','XXL'] end) s(size)
where p.slug in ('classic-hoodie','classic-t-shirt','classic-polo','canvas-tote','oversize-hoodie','oversize-t-shirt','team-polo','large-tote')
on conflict do nothing;

alter policy products_select_active_or_admin on public.products
using (public.is_admin() or (is_active and exists(select from public.categories c where c.id=category_id and c.is_active)));

-- Admin insert runs under the caller's RLS. A bad variant rolls back the product too.
create function public.add_product(product jsonb, variants jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 if not public.is_admin() or coalesce(jsonb_array_length(variants),0)=0 then raise exception 'Invalid request'; end if;
 insert into public.products(slug,name,name_en,description,description_en,category_id,price,is_active)
 values(product->>'slug',product->>'name',product->>'name_en',product->>'description',product->>'description_en',
 (product->>'category_id')::uuid,(product->>'price')::integer,(product->>'is_active')::boolean) returning id into result;
 insert into public.product_variants(product_id,color_key,color_name,color_hex,size,stock_quantity)
 select result,v.color_key,v.color_name,v.color_hex,v.size,v.stock_quantity
 from jsonb_to_recordset(variants) v(color_key text,color_name text,color_hex text,size text,stock_quantity integer);
 return result;
end; $$;
revoke all on function public.add_product(jsonb,jsonb) from public,anon;
grant execute on function public.add_product(jsonb,jsonb) to authenticated;

-- 07_checkout.sql
-- Each order line owns an immutable print snapshot. Retain the existing draft rows.
alter table public.custom_designs drop constraint if exists custom_designs_user_id_product_id_key;
alter table public.orders add column request_id uuid, add column paid_at timestamptz,
 add constraint orders_request_key unique(user_id,request_id);
-- Keep legacy pending orders compatible. New orders are sealed by the checkout function.
revoke insert on public.orders from authenticated;
grant insert(id,user_id,recipient_name,phone,address,note,status,total_price) on public.orders to authenticated;
revoke update on public.orders from authenticated;
grant update(status) on public.orders to authenticated;
alter policy order_items_insert_own_pending on public.order_items with check (
 exists (select from public.orders o where o.id=order_id and o.user_id=auth.uid()
 and o.status='pending' and o.request_id is null and o.paid_at is null)
 and (custom_design_id is null or exists (select from public.custom_designs d
 where d.id=custom_design_id and d.user_id=auth.uid() and d.product_id=order_items.product_id))
);

-- Reserve a write-once namespace for order PNGs. Draft paths retain their old behavior.
create policy order_files_no_update on storage.objects as restrictive for update to authenticated
 using (bucket_id<>'custom-designs' or split_part(name,'/',2)<>'orders')
 with check (bucket_id<>'custom-designs' or split_part(name,'/',2)<>'orders');
create policy order_files_no_delete on storage.objects as restrictive for delete to authenticated
 using (bucket_id<>'custom-designs' or split_part(name,'/',2)<>'orders');

create function public.place_order(request_key uuid,recipient text,contact text,delivery text,lines jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 buyer uuid:=auth.uid(); result uuid; line jsonb; product uuid; design uuid;
 file_name text; prefix text; current_price integer;
begin
 if buyer is null or request_key is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||request_key::text,0));
 select id into result from public.orders where user_id=buyer and request_id=request_key;
 if found then return result; end if;
 if coalesce(length(trim(recipient)),0) not between 1 and 100 or coalesce(contact,'') !~ '^[+]?[0-9]{8,15}$'
 or coalesce(length(trim(delivery)),0) not between 3 and 500 or coalesce(jsonb_array_length(lines),0) not between 1 and 50
 then raise exception 'Invalid checkout'; end if;
 insert into public.orders(user_id,request_id,recipient_name,phone,address)
 values(buyer,request_key,trim(recipient),contact,trim(delivery)) returning id into result;
 prefix:=buyer::text||'/orders/'||request_key::text||'/';
 for line in select value from jsonb_array_elements(lines) order by value->>'variant_id' loop
   select p.id,p.price into product,current_price from public.product_variants v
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
     values(buyer,product,'{"format":"png","width":600,"height":700}',line->>'front',line->>'back') returning id into design;
   end if;
   -- Existing triggers lock the variant, check stock, snapshot price and recalculate total.
   insert into public.order_items(order_id,variant_id,quantity,custom_design_id)
   values(result,(line->>'variant_id')::uuid,(line->>'quantity')::integer,design);
 end loop;
 return result;
end; $$;
revoke all on function public.place_order(uuid,text,text,text,jsonb) from public,anon;
grant execute on function public.place_order(uuid,text,text,text,jsonb) to authenticated;

create function public.order_artwork()
returns table(line_id uuid,front_path text,back_path text)
language sql stable security definer set search_path='' as $$
 select i.id,d.front_image_path,d.back_image_path from public.order_items i
 join public.orders o on i.order_id=o.id join public.custom_designs d on i.custom_design_id=d.id
 where public.is_admin() and o.request_id is not null;
$$;
revoke all on function public.order_artwork() from public,anon;
grant execute on function public.order_artwork() to authenticated;

-- Adapt the existing table. Preserve payment_id, numeric amounts, timestamps and statuses.
-- Currency is unknown for old payments. Defaults only apply to new rows.
alter table public.payments
 add column currency text,
 add column checkout_url text,
 alter column id set default gen_random_uuid(),
 alter column created_at set default now(),
 alter column status set default 'creating';
alter table public.payments
 alter column currency set default 'MNT',
 add constraint ag_payment_details check (
   currency is not null and currency='MNT' and amount>0 and amount=trunc(amount)
   and status in ('creating','pending','paid','failed')
 ) not valid;

do $compatibility$
declare
 payment_table regclass := 'public.payments'::regclass;
 rule record;
begin
 if not exists (select from pg_constraint where conrelid=payment_table and contype='p') then
   alter table public.payments add primary key (id);
 elsif not exists (
   select from pg_constraint where conrelid=payment_table and contype='p'
   and conkey=array[(select attnum from pg_attribute where attrelid=payment_table and attname='id')]
 ) then
   raise exception 'Expected payments.id as primary key. Review existing keys.';
 end if;
 if not exists (
   select from pg_constraint where conrelid=payment_table and contype='f'
   and confrelid='public.orders'::regclass
   and conkey=array[(select attnum from pg_attribute where attrelid=payment_table and attname='order_id')]
   and confkey=array[(select attnum from pg_attribute where attrelid='public.orders'::regclass and attname='id')]
 ) then
   alter table public.payments add constraint ag_payment_order_fk
     foreign key (order_id) references public.orders(id) on delete restrict;
 end if;
 if not exists (
   select from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=i.indkey[0]
   where i.indrelid=payment_table and i.indisunique and i.indisvalid and i.indnkeyatts=1
   and i.indpred is null and a.attname='invoice_id'
 ) then
   create unique index ag_payment_invoice on public.payments(invoice_id);
 end if;

 -- Older status checks often allow only pending/paid/failed. Keep their expression
 -- and allow the server to reserve a row before it receives the gateway invoice.
 for rule in
   select conname,pg_get_expr(conbin,conrelid) as expression,convalidated
   from pg_constraint where conrelid=payment_table and contype='c'
   and conkey=array[(select attnum from pg_attribute where attrelid=payment_table and attname='status')]
 loop
   execute format('alter table public.payments drop constraint %I',rule.conname);
   execute format(
     'alter table public.payments add constraint %I check ((%s) or (status=''creating'' and invoice_id is null and currency=''MNT'')) not valid',
     rule.conname,rule.expression);
   if rule.convalidated then
     execute format('alter table public.payments validate constraint %I',rule.conname);
   end if;
 end loop;
end;
$compatibility$;

-- Exercise legacy CHECK constraints on a private, empty copy. No live orders are written.
do $probe$
begin
 create temporary table ag_payment_probe (like public.payments including defaults including constraints) on commit drop;
 alter table pg_temp.ag_payment_probe enable row level security;
 insert into pg_temp.ag_payment_probe(order_id,amount) values(gen_random_uuid(),1000);
 update pg_temp.ag_payment_probe set status='pending',invoice_id='test',checkout_url='https://example.invalid';
 update pg_temp.ag_payment_probe set status='paid',paid_at=now();
 insert into pg_temp.ag_payment_probe(order_id,amount,status) values(gen_random_uuid(),1000,'failed');
end;
$probe$;

create index if not exists payments_order_idx on public.payments(order_id);
create unique index ag_payments_one_live on public.payments(order_id) where status<>'failed';
alter table public.payments enable row level security;
revoke all on public.payments from public,anon,authenticated;
grant select on public.payments to authenticated;
grant select,insert,update on public.payments to service_role;
grant select on public.orders to service_role;

-- A permissive policy from the old installation must not expose other buyers' rows.
create policy ag_payments_read on public.payments for select to authenticated using (
 exists(select from public.orders o where o.id=payments.order_id)
);
create policy ag_payments_scope on public.payments as restrictive for select to authenticated using (
 exists(select from public.orders o where o.id=payments.order_id and (o.user_id=auth.uid() or public.is_admin()))
);

-- Settlement from 08_payments.sql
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

notify pgrst, 'reload schema';
commit;

-- Only return schema information, never buyer or payment details.
select
 to_regprocedure('public.place_order(uuid,text,text,text,jsonb)') is not null as checkout_ready,
 to_regprocedure('public.settle_payment(text,uuid,integer,text)') is not null as settlement_function_ready,
 (select relrowsecurity from pg_class where oid='public.payments'::regclass) as payment_rls_enabled,
 exists(select from storage.buckets where id='custom-designs' and public is false) as design_bucket_private;
