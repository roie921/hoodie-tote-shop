drop trigger if exists on_auth_user_created on auth.users;

drop table if exists
  public.payments,
  public.order_items,
  public.orders,
  public.custom_designs,
  public.saved_designs,
  public.product_variants,
  public.product_colors,
  public.products,
  public.categories,
  public.profiles
cascade;

drop policy if exists "custom_designs_files_select_own"   on storage.objects;
drop policy if exists "custom_designs_files_insert_own"   on storage.objects;
drop policy if exists "custom_designs_files_update_own"   on storage.objects;
drop policy if exists "custom_designs_files_delete_own"   on storage.objects;
drop policy if exists "custom_designs_files_select_admin" on storage.objects;

drop function if exists public.handle_new_user();
drop function if exists public.touch_updated_at();
drop function if exists public.reset_new_order();
drop function if exists public.set_order_item_price();
drop function if exists public.set_order_item_details();
drop function if exists public.recalculate_order_total();
drop policy if exists order_files_no_update on storage.objects;
drop policy if exists order_files_no_delete on storage.objects;
drop function if exists public.add_product(jsonb,jsonb);
drop function if exists public.place_order(uuid,text,text,text,jsonb);
drop function if exists public.order_artwork();
drop function if exists public.settle_qpay_payment(uuid,text,uuid,text,integer,text);
drop function if exists public.settle_payment(text,uuid,integer,text);
drop function if exists public.is_admin();
