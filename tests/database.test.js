import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

test('upgrade, original RLS suite, atomic checkout, stock and payment settlement', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  const sql = (file) => readFileSync('supabase/' + file + '.sql', 'utf8')
  await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 create schema auth;
 create schema storage;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$
 select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid; $$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/'); $$;
 alter table storage.objects enable row level security;
 grant usage on schema auth,storage,public to authenticated,anon,service_role;
 grant all on storage.objects to authenticated;
 `)
  for (const file of [
    '01_schema',
    '02_rls_policies',
    '03_seed',
    '04_storage',
    '06_catalog',
    '07_checkout',
    '08_payments',
  ])
    await db.exec(sql(file))
  const suite = await db.exec(sql('tests/rls_tests'))
  const checks = suite.at(-1).rows
  assert.ok(checks.length >= 45)
  assert.deepEqual(
    checks.filter((row) => row.result !== 'PASS'),
    [],
  )
  t.diagnostic(checks.length + ' original RLS checks')
  const scalar = async (q) => Object.values((await db.query(q)).rows[0])[0]
  assert.equal(await scalar('select count(*) from products'), 8)
  const buyer = '10000000-0000-4000-8000-000000000001'
  const request = '10000000-0000-4000-8000-000000000002'
  const variant = await scalar(
    `select v.id from product_variants v join products p on v.product_id=p.id where p.slug='classic-polo' limit 1`,
  )
  const login = `set role authenticated;set request.jwt.claims='{"sub":"${buyer}"}';`
  await db.exec(`insert into auth.users(id) values('${buyer}');${login}`)
  const asset = buyer + '/orders/' + request + '/abc-front.png'
  await db.exec(`insert into storage.objects values('custom-designs','${asset}')`)
  const line = { price: 55000, quantity: 2, variant_id: variant, front: asset }
  const place = (lines) =>
    scalar(`select place_order('${request}','Test','12345678','Somewhere','${JSON.stringify(lines)}')`)
  await assert.rejects(place([line, { ...line, quantity: 21 }]), /Not enough stock/)
  await assert.rejects(place([{ ...line, price: 1 }]), /Catalog changed/)
  await assert.rejects(place([{ ...line, front: 'foreign.png' }]), /Invalid artwork/)
  assert.equal(await scalar('select count(*) from orders'), 0)
  const id = await place([line])
  assert.equal(await place([line]), id)
  assert.equal(await scalar('select total_price from orders'), 110000)
  assert.equal(await scalar(`select stock_quantity from product_variants where id='${variant}'`), 18)
  await assert.rejects(
    db.exec(`insert into order_items(order_id,variant_id,quantity) values('${id}','${variant}',1)`),
    /row-level security/,
  )
  const settle = (amount) => scalar(`select settle_payment('invoice-1','${id}',${amount},'MNT')`)
  await assert.rejects(settle(110000), /permission denied/)
  await db.exec(
    `reset role;insert into payments(order_id,amount,invoice_id,status) values('${id}',110000,'invoice-1','pending');set role service_role;`,
  )
  await assert.rejects(settle(1), /Invoice mismatch/)
  assert.equal(await settle(110000), true)
  assert.equal(await settle(110000), false)
  assert.equal(await scalar('select status from orders'), 'processing')
  await db.exec(`set role authenticated;set request.jwt.claims='{"sub":"${request}"}';`)
  assert.equal(await scalar('select count(*) from payments'), 0)
  await db.exec(`reset role; update profiles set role='admin' where id='${buyer}'; ${login}`)
  const product = {
    name: 'A',
    slug: 'admin-new',
    description: 'test',
    is_active: true,
    price: 500,
    category_id: await scalar("select id from categories where slug='tote'"),
  }
  const newVariant = { color_key: 'black', color_name: 'Black', color_hex: '#111111', stock_quantity: 5 }
  const add = (variants) =>
    scalar(`select add_product('${JSON.stringify(product)}','${JSON.stringify(variants)}')`)
  await assert.rejects(add([newVariant, newVariant]), /duplicate key/)
  assert.equal(await scalar("select count(*) from products where slug='admin-new'"), 0)
  await add([newVariant])
  assert.equal(await scalar("select count(*) from products where slug='admin-new'"), 1)
  assert.equal(await scalar('select count(*) from order_artwork()'), 1)
})
