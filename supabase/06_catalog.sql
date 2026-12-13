-- Apply once after 01–04, without resetting existing tables.
begin;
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
commit;
