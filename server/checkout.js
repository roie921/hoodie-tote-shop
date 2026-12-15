import QRCode from 'qrcode'

export function safeUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid URL')
  return url.href
}

// Only a definitive rejection can release a reserved invoice.
export class InvoiceRejected extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

function shortLink(link) {
  if (typeof link !== 'string' || !/^https:\/\/(s\.)?qpay\.mn\//i.test(link)) return null
  return link
}

export async function paymentPreview({ qrImage, qrText, shortUrl, urls }) {
  // Only return the QR image and the provider's original links to the browser.
  const png = qrImage?.replace(/^data:image\/png;base64,/, '')
  let image = /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png) ? png : null
  if (!image && typeof qrText === 'string' && qrText.trim()) {
    // Encode locally so the payment data never goes to another QR service.
    const dataUrl = await QRCode.toDataURL(qrText, { width: 420, margin: 4 })
    image = dataUrl.split(',')[1]
  }
  const url = shortLink(shortUrl)
  const banks = []
  for (const row of Array.isArray(urls) ? urls : []) {
    if (typeof row?.link !== 'string' || typeof row.name !== 'string' ||
      !/^[a-z][a-z\d+.-]*:\/\/[^\s]+$/i.test(row.link) ||
      /^(javascript|vbscript|data|blob|file|intent|http|about|chrome):/i.test(row.link)) continue
    let logo = null
    if (typeof row.logo === 'string' && /^https:\/\//i.test(row.logo)) {
      try { logo = safeUrl(row.logo) } catch { /* Fall back to the bank's initials. */ }
    }
    banks.push({ name: row.name, description: typeof row.description === 'string' ? row.description : '', link: row.link, logo })
  }
  if (!image && !url && !banks.length) throw new Error('Missing QPay checkout')
  return { image, url, banks }
}
