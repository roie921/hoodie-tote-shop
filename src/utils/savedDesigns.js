import { supabase } from '../lib/supabaseClient'

const sides = ['front', 'back']
const storage = () => supabase.storage.from('custom-designs')

// Persist private PNG layers, not user-controlled Fabric classes or external image URLs.
async function rasterize(object) {
  const image = object.getElement()
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 1600 / Math.max(object.width, object.height))
  canvas.width = Math.max(1, Math.round(object.width * ratio))
  canvas.height = Math.max(1, Math.round(object.height * ratio))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  return {
    blob,
    layer: {
      left: object.left, top: object.top, angle: object.angle,
      scaleX: object.getScaledWidth() / canvas.width,
      scaleY: object.getScaledHeight() / canvas.height,
    },
  }
}

export async function persistDesign(userId, productId, options, images, canvases) {
  const id = crypto.randomUUID()
  const prefix = userId + '/drafts/' + id + '/'
  const uploaded = []
  const design = { format: 'layers-v1', color: options.colorId, size: options.size }
  const row = { id, user_id: userId, product_id: productId, design_json: design }
  async function upload(file, blob) {
    const path = prefix + file
    const { error } = await storage().upload(path, blob, { contentType: 'image/png', upsert: false })
    if (error) throw error
    uploaded.push(path)
    return path
  }
  try {
    for (const side of sides) {
      if (!images[side]) continue
      const objects = canvases[side].getObjects()
      const layers = await Promise.all(objects.map(rasterize))
      design[side] = []
      for (const { blob, layer } of layers) {
        await upload(side + '-' + design[side].length + '.png', blob)
        design[side].push(layer)
      }
      row[side + '_image_path'] = await upload(side + '.png', await (await fetch(images[side])).blob())
    }
    const { error } = await supabase.from('custom_designs').insert(row)
    if (error) throw error
  } catch (error) {
    if (uploaded.length) await storage().remove(uploaded)
    throw error
  }
}

async function readPng(path) {
  const { data, error } = await storage().download(path)
  if (error || data.type !== 'image/png') throw new Error('Invalid layer')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(data)
  })
}

async function readLayer(path, layer) {
  const { left, top, angle, scaleX, scaleY } = layer
  if (![left, top, angle, scaleX, scaleY].every(Number.isFinite) || scaleX <= 0 || scaleY <= 0)
    throw new Error('Invalid transform')
  const src = await readPng(path)
  return { type: 'Image', originX: 'center', originY: 'center', left, top, angle, scaleX, scaleY, src }
}

export async function restoreDesign(userId, row) {
  const prefix = userId + '/drafts/' + row.id + '/'
  const json = {}
  const images = { front: null, back: null }
  for (const side of sides) {
    const layers = row.design_json[side]
    if (!layers) continue
    images[side] = await readPng(prefix + side + '.png')
    json[side] = {
      objects: await Promise.all(layers.map((layer, i) => readLayer(prefix + side + '-' + i + '.png', layer))),
    }
  }
  return { json, images }
}

export async function listDesigns(userId, signal) {
  const { data, error } = await supabase.from('custom_designs')
    .select('id,design_json,front_image_path,back_image_path,updated_at,products(slug,name,name_en,categories(slug)),order_items(color_name,size)')
    .eq('user_id', userId).order('updated_at', { ascending: false }).abortSignal(signal)
  if (error) throw error
  const paths = data.flatMap((row) => [row.front_image_path, row.back_image_path])
    .filter((path) => path?.startsWith(userId + '/'))
  const urls = new Map()
  if (paths.length) {
    const result = await storage().createSignedUrls(paths, 3600)
    if (result.error) throw result.error
    for (const item of result.data) if (item.signedUrl) urls.set(item.path, item.signedUrl)
  }
  return data.map((row) => ({ ...row, front: urls.get(row.front_image_path), back: urls.get(row.back_image_path) }))
}
