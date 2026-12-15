// Display order and labels only. A bank must have its own link on the current invoice.
const supported = [
  { id: 'xacbank', mn: 'Хас банк', en: 'XacBank' },
  { id: 'statebankmongolia', mn: 'Төрийн банк', en: 'State Bank' },
  { id: 'tdbbankv2', mn: 'ХХБ (TDB)', en: 'TDB' },
  { id: 'monpay', mn: 'MonPay', en: 'MonPay' },
  { id: 'toki', mn: 'Toki', en: 'Toki' },
  { id: 'golomtbank', mn: 'Голомт банк', en: 'Golomt Bank' },
  { id: 'khanbank', mn: 'Хаан банк', en: 'Khan Bank' },
  { id: 'socialpay-payment', mn: 'SocialPay', en: 'SocialPay' },
  { id: 'mbank', mn: 'М банк', en: 'M Bank' },
]

const aliases = new Map([
  ['statebank', 'statebankmongolia'],
  ['tdbbank', 'tdbbankv2'],
  ['tdb', 'tdbbankv2'],
  ['golomt', 'golomtbank'],
  ['socialpay', 'socialpay-payment'],
])

export function paymentBanks(banks) {
  if (!Array.isArray(banks)) return []
  const byId = new Map()
  for (const bank of banks) {
    if (typeof bank?.link !== 'string') continue
    const scheme = bank.link.match(/^([a-z][a-z\d+.-]*):\/\/\S+$/i)?.[1].toLowerCase()
    if (!scheme) continue
    // SocialPay's description can be "Голомт банк". Never infer a second link from it.
    const id = aliases.get(scheme) || scheme
    if (!byId.has(id)) byId.set(id, bank)
  }
  return supported.filter(({ id }) => byId.has(id)).map((app) => ({
    ...app,
    link: byId.get(app.id).link,
    logo: byId.get(app.id).logo,
    showGolomt: app.id === 'socialpay-payment' && !byId.has('golomtbank'),
  }))
}
