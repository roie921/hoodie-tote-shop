begin;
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
commit;
