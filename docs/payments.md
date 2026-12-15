# AG төлбөрийн тохиргоо

## 1. Supabase

Шинэ орчинд захиалгын хоёр шинэчлэлтийн дараа [payment_providers.sql](../supabase/migrations/20261215103253_payment_providers.sql) файлыг нэг удаа ажиллуулна. Хуучин орчинд шинэчлэл орсон эсэхийг SQL Editor дээр доорх унших хүсэлтээр шалгаж болно. Гурван баганын хариу дарааллаараа `true`, `false`, `true` байна.

```sql
select
  has_function_privilege('service_role', 'public.settle_qpay_payment(uuid,text,uuid,text,integer,text)', 'execute') as server_can_settle,
  has_function_privilege('authenticated', 'public.settle_qpay_payment(uuid,text,uuid,text,integer,text)', 'execute') as buyer_can_settle,
  (select relrowsecurity from pg_class where oid='public.payments'::regclass) as rls_enabled;
```

## 2. Vercel

Vercel дээр **hoodie-tote-shop → Settings → Environment Variables** хэсэгт орно. Хувьсагч бүрд тохирох орчноо сонгоно. Туршилтын орчинд тусдаа Supabase төсөл, олон нийтээс хандах боломжтой тогтмол HTTPS хаяг ашиглана. Vercel-ийн нэвтрэх хуудас эсвэл өөр домэйн рүү шилжүүлдэг хаяг банкны мэдэгдлийг саатуулна.

| Нэр | Утга |
| --- | --- |
| `APP_ORIGIN` | Нийтэлсэн сайтын үндсэн хаяг. Жишээ нь `https://hoodie-tote-shop.vercel.app` |
| `VITE_SUPABASE_URL` | Тухайн орчны Supabase төслийн URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Мөн төслийн нийтэд ашиглах түлхүүр |
| `SUPABASE_SERVICE_ROLE_KEY` | Мөн төслийн серверийн нууц түлхүүр |
| `QPAY_ENV` | Туршилтын орчинд `sandbox`, бодит орчинд `production`. Хоосон бол унтарна |
| `QPAY_CLIENT_ID` | QPay-аас өгсөн мерчантын `client_id` |
| `QPAY_CLIENT_SECRET` | QPay-аас өгсөн мерчантын `client_secret` |
| `QPAY_INVOICE_CODE` | Мерчантад олгосон `invoice_code` |
| `BOTXON_GATEWAY_URL`, `BOTXON_GATEWAY_KEY`, `BOTXON_WEBHOOK_SECRET` | Botxon-ы өгсөн серверийн тохиргоо |
| `BOTXON_ENABLED` | Нэмэлт тохиргоо. `false` бол унтарна. Тохируулаагүй эсвэл `true` үед дээрх гурван утгыг ашиглана |

QPay болон Botxon-ын түлхүүр, Supabase-ийн серверийн түлхүүрийг **Sensitive** тохиргоогоор хадгална. Эдгээрт `VITE_` угтвар бүү нэм. Энэ төсөлд `.env` Git-д бүртгэлтэй тул нууц утга бичиж болохгүй. Чат, код, зурагт түлхүүр болон callback-ийн бүтэн хаягийг бүү оруул.

Тохиргоогоо хадгалаад шинэ кодоо тухайн орчинд нийтэлнэ. Нийтэлсэн сайт дээр `/api/payments/invoice` хаягийг нээхэд `qpay`, `botxon`, `sandbox` гэсэн гурван утга гарна. Энд `true` гарвал серверийн тохиргоо бүрдсэн гэсэн үг. Түлхүүр зөв эсэхийг нэхэмжлэлээр тусад нь шалгана. Локал `npm run dev` зөвхөн Vite ажиллуулдаг.

## 3. QPay Merchant V2

[Албан ёсны заавар](https://developer.qpay.mn/mn/docs/merchant?version=2.0.0) болон [Postman хүсэлтүүд](https://developer.qpay.mn/api/docs/apis/merchant/export?locale=mn&version=2.0.0)-ийг ашиглана.

1. QPay-аас туршилтын эрх болон бодит дансны эрхээ тусад нь авна. Нэхэмжлэлийн хүчинтэй хугацааг QPay талд тохируулахыг хүснэ. Сайт захиалга үүссэнээс хойш 20 минут тоолно. QPay талын хугацаа нэхэмжлэл үүссэнээс эхэлж болох тул хоёр хугацаа зөрөх боломжтой.
2. Туршилтын орчинд нэвтэрч захиалаад **Миний захиалга → QPay төлбөр** сонгоно. QR, банкны аппын холбоос, дүнг шалгана. Шинэчилж дахин нээхэд нэг нэхэмжлэл буцаах ёстой.
3. Сервер нэхэмжлэл бүрд гарын үсэгтэй `/api/payments/qpay` хаяг үүсгэнэ. QPay POST мэдэгдэл ирэхэд сервер хадгалсан нэхэмжлэлийн дугаараар `/v2/payment/check` дуудна. Хариунд холбогдох талбарууд дутвал гүйлгээний дэлгэрэнгүйг авна. **Төлбөр шалгах** нь мэдэгдэл ирэхээс өмнө QPay-г давтан дуудахгүй. Шууд QPay сонгосон захиалгын төлвийг хуудас нээлттэй үед 15 секунд тутам Supabase-аас уншина.
4. Туршилтын төлбөрийг баталгаажуулсны дараа **Төлбөр шалгах** дарна. Туршилтаар захиалга үйлдвэрлэлд шилжихгүй. Vercel Production дээр `sandbox` унтарна. Бодит төлбөрт **Бэлтгэж байна** төлөв рүү зөвхөн баталгаажсан гүйлгээгээр орно.
5. Тусдаа төлөөгүй нэхэмжлэл үүсгэн цуцлахад QPay-ийн нэхэмжлэлийг эхэлж цуцална. Захиалгын автомат хугацаа дуусахад Supabase захиалгыг цуцалж нөөцийг сэргээнэ. Энэ автомат ажиллагаа QPay-ийн серверт DELETE хүсэлт илгээхгүй.

## 4. Botxon Gateway v1

Botxon-ы мерчантын заавар `botxon_zaavar.txt` дээрх API-г ашиглана. Энэ файлд нууц утга байж болох тул Git-д бүү нэм. Botxon QPay-ийн QR үүсгэдэг. Захиалгын хуудсанд шууд QPay болон Botxon нь тусдаа сонголтууд хэвээр байна. Botxon дангаараа ажиллахад `QPAY_*` болон `APP_ORIGIN` шаардлагагүй.

1. Vercel дээр `BOTXON_GATEWAY_URL=https://botxon.chat` эсэхийг шалгана. Домэйны ард API-ийн зам бүү нэм. `BOTXON_GATEWAY_KEY` болон `BOTXON_WEBHOOK_SECRET`-ийг мөн тухайн орчинд хадгална. Эдгээр гурван утга болон Supabase-ийн серверийн тохиргоо бүрдсэн үед Botxon идэвхжинэ. Түр унтраах бол `BOTXON_ENABLED=false` гэж тохируулна.
2. Botxon-д бүртгүүлсэн webhook URL яг `https://hoodie-tote-shop.vercel.app/api/payments/webhook` эсэхийг шалгана. Шаардлагатай бол Botxon-оор өөрчлүүлнэ. Домэйн өөр бол өөрийн HTTPS домэйныг ашиглана. Шинэ хувилбараа нийтлээд `/api/payments/invoice` хаягаар ороход `botxon` нь `true` байна.
3. Нэвтэрч 100₮-ийн туршилтын бараагаар захиалга үүсгэн **Миний захиалга → Botxon төлбөр** дарна. QR, дүн, банкны аппын холбоосоо шалгана. Хуудсаа дахин нээхэд өмнөх нэхэмжлэл харагдана. Бодит түлхүүр ашигласан үед QR уншуулж шилжүүлэг батлахад бодит мөнгө шилжинэ.
4. Төлбөр хийсний дараа захиалгын төлөв **Бэлтгэж байна** болж, QR арилах ёстой. Төлөв өөрчлөгдөөгүй бол **Төлбөр шалгах** дарна. Мөнгө хасагдсан бол дахин төлөхөөс өмнө гүйлгээг мерчантын данстай тулгана.

### Серверийн ажиллагаа

- `POST /api/gateway/v1/invoices` хүсэлтэд сервер Supabase-аас уншсан бүхэл төгрөгийн дүн, `description`, `orderRef`-ийг дамжуулна. Худалдан авагчийн нэр, утас илгээхгүй. Хариунд ирсэн `id`, `orderRef`, `amount`-ийг шалгаж, `qrImage`, `shortUrl`, `urls`-ийг боловсруулна. Зураг ирээгүй бол `qrText`-ээс сервер дээр QR үүсгэнэ.
- Botxon `invoice.paid` мэдэгдлийг нэг удаа илгээдэг. Сервер хүсэлтийн анхны байтуудын HMAC-SHA256 утгыг `X-Botxon-Signature`-тай тогтмол хугацаанд харьцуулна. Хүчинтэй мэдэгдэлд шууд хариулаад [Vercel waitUntil](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package)-аар гүйлгээг шалгана. HTTP 200 нь мэдэгдэл хүлээн авсныг илтгэнэ.
- Зөвхөн `GET /api/gateway/v1/invoices/{id}` хариуны дугаар, захиалга, дүн таарч, төлөв `paid` үед сервер төлбөрийг баталгаажуулна. Мэдэгдэл ирвэл `paymentId`-г мөн хадгална. Хуудас идэвхтэй үед 15 секунд тутам, банкны аппаас эргэн ирэхэд болон гараар шалгахад хүлээгдэж буй Botxon нэхэмжлэлийн төлөв шинэчлэгдэнэ.
- Банкны мэдэгдэл ирээгүй, хуудас хаалттай нөхцөлд дараагийн шалгалт хүртэл төлөв хүлээгдэж болно. Botxon-ы зааварт цуцлах API байхгүй. Сайт дээр захиалга цуцлагдсан ч өмнө нээсэн QR-аар мөнгө шилжүүлэхгүй байхыг анхаарна. Хоцорсон баталгаатай мэдэгдлийг `review_at` баганаар шалгана. Автоматаар мөнгө буцаахгүй.
- HTTP 429 ирвэл нэг минут хүлээгээд дахин оролдоно. Хариу тасарч өмнөх хүсэлт амжилттай эсэх нь тодорхойгүй бол давхар нэхэмжлэл автоматаар үүсгэхгүй. `orderRef` дугаараар Botxon-оос тулгана.

## 5. Хяналт

Нэг захиалгад нэг л идэвхтэй нэхэмжлэл үүснэ. Хүсэлтийн хариу тасарч `creating` төлөв удаан үргэлжилбэл мерчантын самбараас тулгаж шалгана. Эргэлзээтэй үед хэрэглэгчээр дахин төлүүлэхгүй. QPay-ийн `sender_invoice_no` нь `payments.id` дугаарын зураасгүй хэлбэр.

Цуцалсан захиалгын төлбөр баталгаажвал захиалгыг сэргээхгүй. Дараах хүсэлтээр хоцорсон гүйлгээг илрүүлж мерчантын данстай тулгана. Автоматаар мөнгө буцаахгүй.

```sql
select provider, invoice_id, payment_id, amount, review_at
from public.payments where review_at is not null order by review_at desc;
```

## Өөрчлөлтийн жагсаалт

| Файл | Өөрчлөлт |
| --- | --- |
| `supabase/migrations/20261215103253_payment_providers.sql` | Үйлчилгээ, орчин, нэхэмжлэлийн мэдээлэл, давхардлын хамгаалалт, QPay гүйлгээ баталгаажуулах функц |
| `supabase/00_reset.sql` | Зөвхөн нэг удаагийн туршилтын санг цэвэрлэхэд шинэ функцийг устгана |
| `server/qpay.js` | Токен, нэхэмжлэл, QR, цуцлалт, баталгаажуулалт |
| `server/gateway.js` | Botxon v1 нэхэмжлэл, гарын үсэг, баталгаажуулалт, хоцорсон гүйлгээ |
| `server/checkout.js` | Хоёр үйлчилгээнд QR зураг үүсгэх, банкны холбоос шүүх |
| `package.json`, `package-lock.json` | `qrcode`, `@vercel/functions` сангууд |
| `server/payments.js` | Хэрэглэгчийн эрх, үйлчилгээний сонголт, дүн, давхар хүсэлт болон мэдэгдлийг шалгана |
| `api/payments/invoice.js` | GET тохиргооны төлөв, POST нэхэмжлэл |
| `api/payments/qpay.js` | QPay-ийн POST мэдэгдэл |
| `api/payments/cancel.js` | Худалдан авагч эсвэл админы QPay цуцлалт |
| `src/pages/Orders.jsx` | Сонгосон төлбөр, төлөв шинэчлэх, цуцлах ажиллагаа |
| `src/components/OrderCard.jsx` | Төлбөрийн хэсгийг захиалгын хугацаатай холбоно |
| `src/components/PaymentOptions.jsx` | Хоёр сонголт, QR код, банкны апп, туршилтын төлөв |
| `tests/payments.test.js` | Гадаад серверийг дуурайлгасан төлбөрийн хүсэлтүүд |
| `tests/shop.test.js` | Botxon гарын үсэг, үйлчилгээний тусгаарлалт |
| `tests/storefront.test.js` | Товч, QR болон төлөв солих тест |
| `tests/database.test.js` | RLS, давхар төлбөр, хугацаа, хоцорсон гүйлгээ |
| `.env.example`, `README.md`, `docs/payments.md` | Орчны тохиргоо болон шалгах дараалал |

Санал болгох Git commit-ууд

1. `feat(db): isolate payment providers and deduplicate QPay receipts`
2. `feat(payments): add direct QPay Merchant V2 and route Botxon separately`
3. `feat(orders): show payment methods and QPay QR checkout`
4. `feat(payments): integrate Botxon Gateway v1 and verify signed notifications with status polling`
5. `docs(payments): document merchant setup and verification`
