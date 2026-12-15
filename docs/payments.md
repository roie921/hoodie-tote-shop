# Botxon төлбөр

## Захиалгын урсгал

Худалдан авагч нэр, утас, хүсвэл нэмэлт тайлбараа оруулж **Төлбөр төлөх** товч дарна. Сервер захиалгыг хадгалахад `place_order` буцаасан дугаараар `/orders/:orderId/payment` нээгдэнэ. Энэ хуудас Botxon-оос QPay QR, банкны аппын холбоос, логог авна. Төлбөрийн үйлчилгээ сонгох нэмэлт алхам байхгүй.

**Миний захиалга → QPay төлбөр** холбоосоор идэвхтэй нэхэмжлэлийг дахин нээж болно. Захиалгын жагсаалт үзэхэд шинэ нэхэмжлэл үүсэхгүй. Хугацаа дууссан, цуцалсан эсвэл төлөгдсөн захиалгын QR кодыг дахин харуулахгүй.

## Supabase

Шинэ орчинд захиалгын хоёр шинэчлэлтийн дараа [төлбөрийн хүснэгтийн өөрчлөлт](../supabase/migrations/20261215103253_payment_providers.sql), дараа нь [зөвхөн Botxon ашиглах өөрчлөлт](../supabase/migrations/20261215113713_botxon_only.sql)-ийг нэг удаа ажиллуулна. Өмнөх шинэчлэлтийн түүх хадгалагдана. Хуучин хувилбарын илгээдэг `sandbox` багана зөвхөн `false` утга авна. Сервер төлбөр баталгаажуулахад `settle_payment` ашиглана.

## Vercel

**Settings → Environment Variables** хэсэгт дараах утгуудыг тухайн орчинд тохируулна.

| Нэр | Утга |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase төслийн URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Нийтэд ашиглах түлхүүр |
| `SUPABASE_SERVICE_ROLE_KEY` | Зөвхөн серверийн нууц түлхүүр |
| `BOTXON_GATEWAY_URL` | `https://botxon.chat` |
| `BOTXON_GATEWAY_KEY`, `BOTXON_WEBHOOK_SECRET` | Botxon-ы серверийн нууц түлхүүрүүд |
| `BOTXON_ENABLED` | Түр унтраах бол `false`, бусад үед `true` эсвэл тохируулахгүй орхино |

Нууц түлхүүрийг Vercel дээр Sensitive тохиргоотой хадгална. Git-д бүртгэлтэй `.env` файлд бичихгүй. Botxon-ы бүртгэл дээр webhook URL нь `https://hoodie-tote-shop.vercel.app/api/payments/webhook` байх ёстой. Домэйн солигдвол хаягийг шинэчилнэ.

Нийтэлсний дараа `GET /api/payments/invoice` дээр `{"botxon":true}` гарвал тохиргооны нэр, утга бүрдсэн байна. Бодит эрх, webhook-ийн ажиллагааг нэхэмжлэлээр тусад нь баталгаажуулна. Vite дангаараа Vercel Functions ажиллуулахгүй.

## Серверийн ажиллагаа

- Нэвтэрсэн хэрэглэгч `POST /api/payments/invoice` болон `POST /api/payments/status` руу зөвхөн захиалгын дугаар илгээнэ. Сервер эзэмшигч, төлөв, дүн, хугацааг Supabase-аас шалгана.
- Botxon Gateway v1-ийн `qrImage` байхгүй бол сервер `qrText`-ээс QR үүсгэнэ. Лого ирээгүй эсвэл татагдаагүй бол [QPay-ийн жагсаалт](https://qpay.mn/q)-аас авсан `public/images/banks/` доторх тохирох лого эсвэл эхний үсгийг харуулна.
- `src/data/paymentBanks.js` нь Хас банк, Төрийн банк, ХХБ (TDB), MonPay, Toki, Голомт банк, Хаан банк, SocialPay, М банк гэсэн дарааллаар нэхэмжлэлд байгаа холбоосыг тус бүр нэг удаа харуулна. Голомтын тусдаа холбоос ирээгүй бол SocialPay товч дээр банкны нэрийг давхар харуулна.
- Сервер webhook-ийн анхны байтуудын HMAC-SHA256 гарын үсгийг шалгана. Botxon-ы `GET /api/gateway/v1/invoices/{id}` хариуны дугаар, захиалга, дүн таарч, төлөв `paid` байвал төлбөрийг баталгаажуулна.
- Нээлттэй төлбөр болон захиалгын хуудас 15 секунд тутам, банкны аппаас эргэж ирэхэд төлөв шалгана. Мөн **Төлбөр шалгах** товч бий. Хуудас хаалттай бол webhook-д тулгуурлана.
- Botxon-ы зааварт нэхэмжлэл цуцлах API байхгүй. Цуцалсан болон хугацаа дууссан захиалгын хуучин QR-аар бүү төл. Хоцорч баталгаажсан гүйлгээний `review_at` утгыг шалгаж, мерчантын данстай тулгана. Автоматаар мөнгө буцаахгүй.
- Сүлжээний алдааны дараа `creating` хэвээр бол давхар нэхэмжлэл үүсгэхгүй. Мерчантын бүртгэлээс захиалгын дугаар буюу `orderRef`-ээр шалгана.

## Өөрчлөлтүүд ба Git commit

| Файл | Өөрчлөлт |
| --- | --- |
| `server/payments.js`, `server/gateway.js`, `server/checkout.js` | Зөвхөн Botxon, нэхэмжлэлийн дүн, хугацаа, банкны логог буцаана |
| `server/qpay.js`, `api/payments/qpay.js`, `api/payments/cancel.js` | Шууд холболтын код болон замуудыг хассан |
| `supabase/migrations/20261215113713_botxon_only.sql`, `supabase/00_reset.sql` | Нэг үйлчилгээний хязгаарлалт, хуучин функцийн цэвэрлэгээ |
| `src/App.jsx`, `src/pages/Checkout.jsx`, `src/lib/payments.js` | Шинэ захиалгын төлбөрийн зам болон хүсэлт |
| `src/pages/Payment.jsx`, `src/pages/Payment.css`, `src/components/BankApps.jsx` | QR, дүн, банкны аппын жагсаалт, төлөв |
| `src/pages/Orders.jsx`, `src/components/OrderCard.jsx`, `src/components/PaymentDeadline.jsx` | Хуучин нэхэмжлэлээ нээх, төлөв ба хугацаа шалгах |
| `src/components/PaymentOptions.jsx` | Сонголтын хэсгийг хассан |
| `tests/database.test.js`, `tests/payments.test.js`, `tests/shop.test.js`, `tests/storefront.test.js` | Өгөгдлийн сан, давхар төлбөр, QR болон банкны холбоосын тест |
| `.env.example`, `README.md`, `docs/changes.md`, `docs/payments.md` | Серверийн тохиргоо, шалгах алхмууд |

1. `refactor(payments): keep Botxon as the only invoice gateway`
2. `feat(checkout): open QPay QR and bank app links after placing an order`
