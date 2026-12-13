export const sizes = ['S', 'M', 'L', 'XL', 'XXL']
export const palette = {
  hoodie: ['black', 'green', 'white', 'gray', 'beige'],
  't-shirt': ['white', 'black', 'green'],
  polo: ['green', 'black', 'white'],
  tote: ['natural', 'burgundy', 'gray', 'black'],
}
export const categories = Object.keys(palette)
export const colors = {
  black: ['Хар', '#202120'],
  white: ['Цагаан', '#f4f4f2'],
  green: ['Ойн ногоон', '#18392b'],
  gray: ['Саарал', '#aaa6a1'],
  beige: ['Шаргал', '#e2d6c2'],
  natural: ['Байгалийн өнгө', '#ead4b8'],
  burgundy: ['Хүрэн улаан', '#640f28'],
}
// Preview only. SQL inventory always takes precedence.
const samples = [
  [
    'classic-hoodie',
    'hoodie',
    'Классик худи',
    'Classic hoodie',
    89000,
    'Зөөлөн хөвөн даавуун худи. Урд талдаа халаастай.',
    'Soft cotton hoodie with a front pouch pocket.',
  ],
  [
    'classic-t-shirt',
    't-shirt',
    'Классик футболк',
    'Classic T-shirt',
    35000,
    'Дугуй захтай, өдөр тутмын хөвөн футболк.',
    'Everyday cotton tee with a classic crew neck.',
  ],
  [
    'classic-polo',
    'polo',
    'Классик поло цамц',
    'Classic polo',
    55000,
    'Товчтой зах, богино ханцуйтай поло цамц.',
    'Short sleeves with a button placket and soft collar.',
  ],
  [
    'canvas-tote',
    'tote',
    'Даавуун цүнх',
    'Canvas tote',
    25000,
    'Өдөр тутам хэрэглэх урт бариултай цүнх.',
    'Sturdy everyday canvas tote with long handles.',
  ],
  [
    'oversize-hoodie',
    'hoodie',
    'Оверсайз худи',
    'Oversized hoodie',
    99000,
    'Сул, чөлөөтэй загвартай худи.',
    'Relaxed fit hoodie with extra room for layering.',
  ],
  [
    'oversize-t-shirt',
    't-shirt',
    'Оверсайз футболк',
    'Oversized T-shirt',
    42000,
    'Өргөн мөртэй, сул загварын футболк.',
    'Roomy T-shirt with relaxed shoulders.',
  ],
  [
    'team-polo',
    'polo',
    'Багийн поло цамц',
    'Team polo',
    62000,
    'Байгууллага, хамт олны логог хэвлэхэд тохиромжтой.',
    'A team polo for staff and event logos.',
  ],
  [
    'large-tote',
    'tote',
    'Том даавуун цүнх',
    'Large tote',
    32000,
    'Ном, компьютер багтах өргөн загвар.',
    'Roomy tote for books and a laptop.',
  ],
]
export function previewRows() {
  return samples.map(([slug, type, name, name_en, price, description, description_en]) => ({
    slug,
    name,
    name_en,
    price,
    description,
    description_en,
    is_active: true,
    categories: { slug: type, is_active: true },
    preview: true,
    product_variants: palette[type].flatMap((key) =>
      (type === 'tote' ? [null] : sizes).map((size) => ({
        id: `preview-${slug}-${key}-${size}`,
        size,
        color_key: key,
        color_name: colors[key][0],
        color_hex: colors[key][1],
        is_active: true,
        stock_quantity: 20,
      })),
    ),
  }))
}
