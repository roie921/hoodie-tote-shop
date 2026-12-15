import { useProducts } from '../hooks/store'
import { Link } from 'react-router-dom'
import { useRef } from 'react'
import { ArrowRight, ArrowUpRight, ArrowLeft, Palette, Layers, ScanEye, PenTool } from 'lucide-react'
import { useUI } from '../hooks/useUI'
import { categories } from '../data/products'
import { Contact } from '../components/Footer'
import ProductCard from '../components/ProductCard'
import CatalogState from '../components/CatalogState'

function Album() {
  const { t } = useUI()
  const reel = useRef(null)
  const move = (direction) =>
    reel.current.scrollBy({
      left: direction * reel.current.clientWidth * 0.68,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  return (
    <section className="section" id="album">
      <div className="headline">
        <h2 className="title">{t('album')}</h2>
        <div className="flex gap-2">
          {[-1, 1].map((dir) => (
            <button
              className="icon border border-sand"
              key={dir}
              onClick={() => move(dir)}
              aria-label={dir < 0 ? t('Өмнөх', 'Previous') : t('Дараах', 'Next')}
            >
              {dir < 0 ? <ArrowLeft /> : <ArrowRight />}
            </button>
          ))}
        </div>
      </div>
      <div className="album" ref={reel} tabIndex={0} role="region" aria-label={t('album')}>
        {['hoodie', 'tote', 'polo', 't-shirt', 'hoodie'].map((key, i) => (
          <Link
            to={'/products?category=' + key}
            className="print"
            style={{ '--tilt': [-4, 3, -2, 4, -3][i] + 'deg' }}
            key={i}
          >
            <figure>
              <img
                loading="lazy"
                src={'/images/shop/' + (i === 4 ? 'campaign' : 'sample-' + i) + '.webp'}
                alt={t(key)}
              />
              <figcaption>
                {
                  [
                    t('Ойн хээ', 'Pine stitch'),
                    t('Цэцгэн хээ', 'Wildflowers'),
                    t('Уулсын дүрс', 'Summit'),
                    t('Талын адуу', 'Steppe horses'),
                    t('Нар мандахуй', 'Sunrise'),
                  ][i]
                }
              </figcaption>
            </figure>
          </Link>
        ))}
      </div>
    </section>
  )
}
export default function Home() {
  const { t } = useUI()
  const { products, loading, categoryNames } = useProducts()
  const featured = categories.map((key) => products.find((p) => p.category === key)).filter(Boolean)
  const advantages = [
    [
      Palette,
      t('Өөрийн зураг', 'Your artwork'),
      t(
        'Лого эсвэл зургаа оруулж, дэвсгэрийг нь арилгаарай.',
        'Upload a logo or photo and remove its background.',
      ),
    ],
    [
      Layers,
      t('Хоёр талын хэвлэл', 'Two-sided printing'),
      t('Урд, ар талд өөр өөр зураг байрлуулах боломжтой.', 'Choose a different design for each side.'),
    ],
    [
      ScanEye,
      t('Шууд харах', 'Live preview'),
      t(
        'Өнгө, хэмжээ, байрлалыг захиалахаас өмнө шалгаарай.',
        'Check your colors, scale and placement before you order.',
      ),
    ],
  ]
  return (
    <main className="wrap">
      <section className="hero">
        <div className="hero-copy">
          <span className="kicker">{t('Захиалгат хэвлэл', 'Custom print studio')}</span>
          <h1>
            {t('Өөрийн хэв', 'Your style,')}
            <br />
            <span className="green">{t('маягийг бүтээ.', 'your design.')}</span>
          </h1>
          <p>
            {t(
              'Малгайтай цамц, футболк, поло цамц, даавуун цүнхэн дээр өөрийн зураг, логог хэвлүүлээрэй.',
              'Print your artwork on hoodies, T-shirts, polo shirts and canvas totes.',
            )}
          </p>
          <div className="flex flex-wrap gap-3 mt-7">
            <Link className="btn primary" to="/products?design=1">
              <PenTool />
              {t('custom')}
            </Link>
            <Link className="btn secondary" to="/products">
              {t('browse')}
              <ArrowRight />
            </Link>
          </div>
        </div>
        <img
          fetchPriority="high"
          src="/images/shop/campaign.webp"
          alt={t('Уулын зурагтай малгайтай цамц болон даавуун цүнх', 'Hoodie and tote with mountain prints')}
        />
      </section>
      <section className="section">
        <div className="headline">
          <h2 className="title">{t('Онцлох бүтээгдэхүүн', 'Featured products')}</h2>
          <Link className="more" to="/products">
            {t('Бүгдийг үзэх', 'View all')}
            <ArrowRight />
          </Link>
        </div>
        <CatalogState />
        {!loading && (
          <div className="grid-shop">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>
      <section className="section">
        <h2 className="title mb-6">{t('Ангиллаар үзэх', 'Shop by category')}</h2>
        <div className="grid-shop">
          {categories
            .filter((k) => categoryNames[k])
            .map((k) => (
              <Link
                key={k}
                className="relative rounded-2xl overflow-hidden group"
                to={'/products?category=' + k}
              >
                <img
                  loading="lazy"
                  className="aspect-5/4 w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  src={
                    '/images/shop/sample-' + ['hoodie', 'tote', 'polo', 't-shirt'].indexOf(k) + '.webp'
                  }
                  alt=""
                />
                <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent pt-10 p-4 text-white font-semibold flex justify-between">
                  {categoryNames[k]}
                  <ArrowUpRight size={19} />
                </span>
              </Link>
            ))}
        </div>
      </section>
      <section className="section">
        <h2 className="title">{t('Яагаад AG гэж?', 'Why AG?')}</h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {advantages.map(([Icon, title, copy]) => (
            <div key={title}>
              <Icon className="green" />
              <h3 className="mt-4 text-xl font-semibold">{title}</h3>
              <p className="mt-2 text-stone">{copy}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="section rounded-3xl bg-beige p-7 md:p-12">
        <h2 className="title">{t('Хэрхэн захиалах вэ?', 'How to order')}</h2>
        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {[
            t('Бүтээгдэхүүн, өнгө, хэмжээгээ сонгоно.', 'Choose a product, color and size.'),
            t('Зургаа байрлуулаад хоёр талыг шалгана.', 'Place your artwork and review both sides.'),
            t(
              'Сагсанд нэмээд нэвтэрч, захиалгаа илгээнэ.',
              'Add to cart, sign in and submit your order.',
            ),
          ].map((step, i) => (
            <li key={step} className="flex gap-4">
              <b className="green text-xl">0{i + 1}</b>
              {step}
            </li>
          ))}
        </ol>
      </section>
      <Album />
      <section id="about" className="section grid gap-8 items-center md:grid-cols-2">
        <img
          src="/images/shop/sample-0.webp"
          alt=""
          loading="lazy"
          className="w-full rounded-2xl aspect-2/1 object-cover"
        />
        <div>
          <h2 className="title mb-4">{t('about')}</h2>
          <p className="text-lg text-stone">
            {t(
              'AG бол захиалгат хувцас, цүнхний хэвлэлийн студи. Бидний түүх, багийн танилцуулга тун удахгүй.',
              'AG is a custom apparel and tote printing studio. Our story and team introduction are coming soon.',
            )}
          </p>
        </div>
      </section>
      <section
        id="contact"
        className="section rounded-3xl bg-[var(--tint)] p-8 md:p-12 flex justify-between items-center flex-wrap gap-6"
      >
        <div>
          <h2 className="title mb-6">{t('contact')}</h2>
          <Contact />
        </div>
        <Link to="/products?design=1" className="btn primary">
          {t('custom')}
          <ArrowRight />
        </Link>
      </section>
    </main>
  )
}
