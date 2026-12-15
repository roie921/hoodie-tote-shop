import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const sql = (file) => readFileSync('supabase/' + file + '.sql', 'utf8').replaceAll('\r', '')
const upgrade = sql('upgrades/existing_shop')
const oldBuyer = '20000000-0000-4000-8000-000000000001'
const oldOrder = '20000000-0000-4000-8000-000000000002'

test('single-file upgrade uses the same storage, catalog, checkout and settlement as a new shop', () => {
  assert.ok(upgrade.includes(sql('04_storage').trim()))
  for (const file of ['06_catalog', '07_checkout', '08_payments']) {
    const source = sql(file)
    const start = file === '08_payments' ? source.indexOf('create function public.settle_payment') : source.indexOf('begin;') + 6
    assert.ok(upgrade.includes(source.slice(start, source.lastIndexOf('commit;')).trim()), file)
  }
})

async function setup(t, { withStorage = true } = {}) {
  const db = new PGlite()
  t.after(() => db.close())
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
  for (const file of ['01_schema', '02_rls_policies', '03_seed'])
    await db.exec(sql(file))
  if (withStorage) await db.exec(sql('04_storage'))
  return db
}

async function legacyShop(t, options) {
  const db = await setup(t, options)
  // Match the exported columns, with a legacy status check and a permissive read policy.
  await db.exec(`
    create table public.payments (
      id uuid primary key, order_id uuid not null references public.orders(id),
      invoice_id text, amount numeric not null,
      status text not null default 'pending' check(status in ('pending','paid','failed')),
      payment_id text, paid_at timestamptz, created_at timestamptz
    );
    alter table public.payments enable row level security;
    grant all on public.payments to anon, authenticated;
    create policy payment_read on public.payments for select using (true);
    insert into auth.users(id) values ('${oldBuyer}');
    insert into orders(id,user_id,recipient_name,phone,address)
      values ('${oldOrder}','${oldBuyer}','Test','12345678','Somewhere');
    insert into payments(id,order_id,invoice_id,amount,status,payment_id,paid_at)
      values (gen_random_uuid(),'${oldOrder}','legacy-invoice',123.45,'paid','old-payment',now());
    update products set price=76543 where slug='classic-hoodie';
    update product_variants set stock_quantity=7 where color_key='black' and size='M';
  `)
  return db
}

test('upgrade installs missing private Storage and supports customer artwork checkout', async (t) => {
  const db = await legacyShop(t, { withStorage: false })
  await db.exec(upgrade)
  await db.exec(sql('04_storage'))
  const buckets = await db.query('select id,public,file_size_limit from storage.buckets')
  assert.deepEqual(buckets.rows, [{ id: 'custom-designs', public: false, file_size_limit: 5242880 }])
  await verifyShop(db, t)
})

test('upgrade fills missing policies and protects designs from old broad grants', async (t) => {
  const db = await legacyShop(t)
  await db.exec(`drop policy custom_designs_files_insert_own on storage.objects;
    update storage.buckets set file_size_limit=2000000;
    insert into storage.objects values('custom-designs','${oldBuyer}/original.png'),('catalog','shirt.png');
    grant select on storage.objects to anon;
    create policy broad_access on storage.objects for all using (true) with check (true);`)
  await db.exec(upgrade)
  assert.equal((await db.query('select file_size_limit from storage.buckets')).rows[0].file_size_limit, 2000000)
  await db.exec('set role anon')
  assert.deepEqual((await db.query('select name from storage.objects')).rows, [{ name: 'shirt.png' }])
  await db.exec(`set role authenticated; set request.jwt.claims='{"sub":"${oldBuyer}"}';`)
  assert.equal((await db.query("select name from storage.objects where bucket_id='custom-designs'")).rows[0].name,
    oldBuyer + '/original.png')
  await db.exec(`insert into storage.objects values('custom-designs','${oldBuyer}/new.png');
    set request.jwt.claims='{"sub":"${oldOrder}"}';`)
  assert.equal((await db.query("select * from storage.objects where bucket_id='custom-designs'")).rows.length, 0)
  await assert.rejects(
    db.exec(`insert into storage.objects values('custom-designs','${oldBuyer}/foreign.png')`),
    /row-level security/,
  )
})

test('upgrade stops before changing a public bucket or disabled Storage RLS', async (t) => {
  const db = await legacyShop(t)
  await db.exec("update storage.buckets set public=true where id='custom-designs'")
  await assert.rejects(db.exec(upgrade), /not private/)
  await db.exec('rollback')
  assert.equal((await db.query('select public from storage.buckets')).rows[0].public, true)
  await db.exec('alter table storage.objects disable row level security')
  await assert.rejects(db.exec(upgrade), /RLS is disabled/)
  await db.exec('rollback')
  await assert.rejects(db.query('select request_id from orders'), /does not exist/)
})

test('upgrade rolls back on duplicate invoices or incompatible existing checks', async (t) => {
  const db = await legacyShop(t)
  await db.exec(`insert into payments(id,order_id,invoice_id,amount,status)
                 values(gen_random_uuid(),'${oldOrder}','legacy-invoice',1,'failed')`)
  await assert.rejects(db.exec(upgrade), /Duplicate invoice IDs/)
  await db.exec(`rollback;
    update payments set invoice_id='second' where status='failed';
    alter table payments add constraint incompatible check (invoice_id is not null);
  `)
  await assert.rejects(db.exec(upgrade), /incompatible/)
  await db.exec('rollback')
  assert.equal((await db.query('select * from payments')).rows.length, 2)
  assert.equal((await db.query('select * from products')).rows.length, 4)
  await assert.rejects(db.query('select request_id from orders'), /does not exist/)
  await assert.rejects(db.query('select currency from payments'), /does not exist/)
})

test('existing shop keeps payments, orders, stock and prices and supports new checkout', async (t) => {
  const db = await legacyShop(t)
  const before = (await db.query('select * from payments')).rows[0]
  const result = await db.exec(upgrade)
  assert.deepEqual(result.at(-1).rows, [
    { checkout_ready: true, settlement_function_ready: true, payment_rls_enabled: true, design_bucket_private: true },
  ])
  await assert.rejects(db.exec(upgrade), /already applied/)
  await db.exec('rollback')
  assert.deepEqual((await db.query('select * from payments')).rows, [
    { ...before, currency: null, checkout_url: null },
  ])
  assert.deepEqual((await db.query('select id,request_id,paid_at from orders')).rows, [
    { id: oldOrder, request_id: null, paid_at: null },
  ])
  const stock = await db.query(`select p.price,v.stock_quantity from product_variants v
    join products p on p.id=v.product_id where p.slug='classic-hoodie' and v.color_key='black' and v.size='M'`)
  assert.deepEqual(stock.rows, [{ price: 76543, stock_quantity: 7 }])
  await db.exec('set role anon')
  await assert.rejects(db.query('select * from payments'), /permission denied/)
  await db.exec(`set role authenticated;set request.jwt.claims='{"sub":"${oldBuyer}"}';`)
  assert.equal((await db.query('select * from payments')).rows.length, 1)
  await assert.rejects(db.exec("update payments set status='failed'"), /permission denied/)
  await db.exec('reset role')
  await verifyShop(db, t)
})

test('upgrade, original RLS suite, atomic checkout, stock and payment settlement', async (t) => {
  const db = await setup(t)
  for (const file of ['06_catalog', '07_checkout', '08_payments']) await db.exec(sql(file))
  await verifyShop(db, t)
})

test('cancellation deletes unpaid orders, restores stock once and keeps designs and receipts', async (t) => {
  const db = await legacyShop(t)
  await db.exec(upgrade)
  // The extension is available on hosted Supabase. Exercise its actual job command in PGlite.
  await db.exec(`create schema cron;
    create table cron.job(name text, schedule text, command text);
    create function cron.schedule(text,text,text) returns void language sql as $$
      insert into cron.job values($1,$2,$3);
    $$;`)
  const migration = sql('migrations/20261215084910_order_lifecycle')
  await db.exec('begin;\n' + migration.replace('create extension if not exists pg_cron;', '') + '\ncommit;')
  const scalar = async (q) => Object.values((await db.query(q)).rows[0])[0]
  const job = await scalar("select command from cron.job where schedule='10 seconds'")
  // Simulate a cancellation made by the old version before upgrading.
  const past = await scalar(`insert into orders(user_id,recipient_name,phone,address)
    values('${oldBuyer}','Test','12345678','Old') returning id`)
  await db.exec(`update orders set status='cancelled' where id='${past}'`)
  await db.exec('begin;\n' + sql('migrations/20261215094116_order_details_and_cancellation') + '\ncommit;')
  await db.exec('begin;\n' + sql('migrations/20261215103253_payment_providers') + '\ncommit;')
  assert.equal(await scalar(`select count(*) from orders where id='${past}'`), 0)
  const policies = (await db.exec(sql('tests/rls_tests'))).at(-1).rows
  assert.deepEqual(policies.filter((row) => row.result !== 'PASS'), [])
  assert.equal(await scalar('select expires_at from orders'), null)
  assert.equal(await scalar("select name from products where slug='classic-hoodie'"), 'Малгайтай цамц')
  const other = '30000000-0000-4000-8000-000000000001'
  const admin = '30000000-0000-4000-8000-000000000002'
  await db.exec(`insert into auth.users(id) values ('${other}'),('${admin}');
    update profiles set role='admin' where id='${admin}'`)
  const login = (id) => db.exec(`set role authenticated; set request.jwt.claims='{"sub":"${id}"}'`)
  const variant = await scalar("select v.id from product_variants v join products p on p.id=v.product_id where p.slug='classic-polo' limit 1")
  const stock = () => scalar(`select stock_quantity from product_variants where id='${variant}'`)
  const line = { price: 55000, quantity: 1, variant_id: variant }
  const order = () => scalar(`select place_order(gen_random_uuid(),'A','12345678','Address','${JSON.stringify([line,line])}')`)
  const change = (id, status) => scalar(`select change_order_status('${id}','${status}')`)
  await login(oldBuyer)
  const requestKey = '30000000-0000-4000-8000-000000000003'
  const preview = oldBuyer + '/orders/' + requestKey + '/abc-front.png'
  await db.exec(`insert into storage.objects values('custom-designs','${preview}')`)
  const submit = () => scalar(`select place_order('${requestKey}','A','12345678','  Print on chest  ',
     '${JSON.stringify([{...line,front:preview},line])}')`)
  const first = await submit()
  assert.equal(await submit(), first)
  assert.equal(await scalar(`select note from orders where id='${first}'`), 'Print on chest')
  assert.equal(await scalar(`select address from orders where id='${first}'`), '')
  await db.exec(`insert into storage.objects values('custom-designs','${oldBuyer}/drafts/test/front.png')`)
  assert.equal(await stock(), 18)
  assert.equal(await scalar(`select expires_at=created_at+interval '20 minutes' from orders where id='${first}'`), true)
  await assert.rejects(scalar(job), /permission denied/)
  await login(other)
  assert.equal(await change(first, 'cancelled'), false)
  await login(oldBuyer)
  assert.equal(await change(first, 'processing'), false)
  assert.equal(await change(first, 'cancelled'), true)
  assert.equal(await change(first, 'cancelled'), false)
  assert.equal(await stock(), 20)
  assert.equal(await scalar(`select count(*) from orders where id='${first}'`), 0)
  assert.equal(await scalar(`select count(*) from order_items where order_id='${first}'`), 0)
  await assert.rejects(submit(), /Checkout cancelled/)
  assert.equal(await scalar(`select design_json->>'category' from custom_designs where front_image_path='${preview}'`), 'polo')
  assert.equal(await scalar(`select design_json->>'color' from custom_designs where front_image_path='${preview}'`),
    await scalar(`select color_key from product_variants where id='${variant}'`))
  const noNotes = await scalar(`select place_order(gen_random_uuid(),'Test','12345678','','${JSON.stringify([line])}')`)
  assert.equal(await scalar(`select note from orders where id='${noNotes}'`), null)
  await login(admin)
  assert.equal(await change(noNotes, 'cancelled'), true)
  await login(oldBuyer)
  assert.equal(await stock(), 20)
  const expired = await order()
  const paid = await order()
  await db.exec(`set role service_role;
    insert into payments(order_id,amount,status,invoice_id) values
    ('${expired}',110000,'pending','expired'), ('${paid}',110000,'pending','valid');
    reset role; update orders set expires_at=now() - interval '1 second' where id='${expired}';
    set role service_role;`)
  await assert.rejects(scalar(`select settle_payment('expired','${expired}',110000,'MNT')`), /Order expired/)
  assert.equal(await scalar(`select settle_payment('valid','${paid}',110000,'MNT')`), true)
  await db.exec(`reset role; update orders set expires_at=now() - interval '1 second' where id='${paid}'`)
  assert.equal(await scalar(job), 1)
  assert.equal(await scalar(job), 0)
  assert.equal(await stock(), 18)
  assert.equal(await scalar(`select count(*) from orders where id='${expired}'`), 0)
  assert.equal(await scalar(`select count(*) from order_items where order_id='${expired}'`), 0)
  assert.equal(await scalar("select cancelled_order_id from payments where invoice_id='expired' and order_id is null"), expired)
  await assert.rejects(scalar(`select settle_payment('expired','${expired}',110000,'MNT')`), /Invoice mismatch/)
  await assert.rejects(db.exec(`insert into payments(order_id,amount) values('${first}',110000)`), /no longer payable/)
  await login(oldBuyer)
  assert.equal(await change(paid, 'cancelled'), false)
  assert.equal(await change(paid, 'shipped'), false)
  await login(admin)
  assert.equal(await scalar("select count(*) from storage.objects where name like '%/drafts/%'"), 0)
  await assert.rejects(db.exec(`update orders set status='processing' where id='${first}'`), /permission denied/)
  assert.equal(await change(paid, 'shipped'), false)
  assert.equal(await change(paid, 'completed'), true)
  assert.equal(await scalar(`select completed_at is not null from orders where id='${paid}'`), true)
  assert.equal(await change(paid, 'cancelled'), false)
  assert.equal(await stock(), 18)

  await login(oldBuyer)
  const ids = [await order(), await order(), await order(), await order()]
  const settleQPay = (index, ref, amount = 110000) => scalar(`select settle_qpay_payment(
    (select id from payments where invoice_id='q${index}'),'q${index}','${ids[index]}','${ref}',${amount},'MNT')`)
  await assert.rejects(settleQPay(0, 'test'), /permission denied/)
  await db.exec('set role service_role')
  for (const [i, id] of ids.entries()) {
    await db.exec(`insert into payments(order_id,amount,provider,sandbox,status,invoice_id) values
      ('${id}',110000,'qpay',${i === 3},'pending','q${i}')`)
  }
  await assert.rejects(db.exec(`insert into payments(order_id,amount) values('${ids[0]}',110000)`), /duplicate key/)
  await assert.rejects(settleQPay(0, 'real', 1), /receipt mismatch/)
  await assert.rejects(settleQPay(3, 'fake'), /receipt mismatch/)
  await assert.rejects(scalar(`select settle_payment('q0','${ids[0]}',110000,'MNT')`), /qpay_paid_receipt/)
  assert.equal(await settleQPay(0, 'real'), 'paid')
  assert.equal(await settleQPay(0, 'real'), 'paid')
  await assert.rejects(settleQPay(0, 'changed'), /receipt mismatch/)
  await assert.rejects(settleQPay(1, 'real'), /duplicate key/)
  await db.exec('reset role')
  assert.equal(await scalar(`select status from orders where id='${ids[0]}'`), 'processing')
  assert.equal(await scalar(`select status from orders where id='${ids[1]}'`), 'pending')
  await login(oldBuyer)
  assert.equal(await change(ids[2], 'cancelled'), true)
  await db.exec('set role service_role')
  assert.equal(await settleQPay(2, 'late'), 'review')
  assert.equal(await scalar("select review_at is not null and order_id is null from payments where invoice_id='q2'"), true)
})

async function verifyShop(db, t) {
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
  await db.exec(`set role service_role;insert into payments(order_id,amount) values('${id}',110000);`)
  assert.equal(
    await scalar(`select status='creating' and currency='MNT' and created_at is not null from payments where order_id='${id}'`),
    true,
  )
  await assert.rejects(db.exec(`insert into payments(order_id,amount) values('${id}',110000)`), /duplicate key/)
  await db.exec(`update payments set status='pending',invoice_id='invoice-1' where order_id='${id}'`)
  await assert.rejects(settle(1), /Invoice mismatch/)
  assert.equal(await settle(110000), true)
  assert.equal(await settle(110000), false)
  assert.equal(await scalar(`select status from orders where id='${id}'`), 'processing')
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
}
