// Flood-fill only the background connected to the outer edge.
// Preserve enclosed areas (e.g. white details inside a logo).
export function removeEdgeColor(data, width, height, tolerance = 42) {
  const count = width * height
  const corners = [0, width - 1, count - width, count - 1].map((i) => data.slice(i * 4, i * 4 + 4))
  const distance = (a, b) => Math.max(...[0, 1, 2, 3].map((k) => Math.abs(a[k] - b[k])))
  const matches = (c) => corners.filter((other) => distance(c, other) <= tolerance).length
  const bg = corners.sort((a, b) => matches(b) - matches(a))[0]
  if (bg[3] < 180 || matches(bg) < 3) return false
  const visited = new Uint8Array(count)
  const queue = new Uint32Array(count)
  let head = 0,
    tail = 0
  function visit(i) {
    if (visited[i]) return
    visited[i] = 1
    const offset = i * 4
    const delta = Math.max(
      Math.abs(data[offset] - bg[0]),
      Math.abs(data[offset + 1] - bg[1]),
      Math.abs(data[offset + 2] - bg[2]),
    )
    if (delta <= tolerance) queue[tail++] = i
  }
  for (let i = 0; i < width; i++) {
    visit(i)
    visit(count - 1 - i)
  }
  for (let i = 0; i < count; i += width) {
    visit(i)
    visit(i + width - 1)
  }
  while (head < tail) {
    const i = queue[head++]
    if (i % width) visit(i - 1)
    if (i % width !== width - 1) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i < count - width) visit(i + width)
  }
  if (!tail || tail === count) return false
  for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0
  return true
}

export function cutout(element) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 2048 / Math.max(element.naturalWidth, element.naturalHeight))
  const w = (canvas.width = Math.max(1, Math.round(element.naturalWidth * scale)))
  const h = (canvas.height = Math.max(1, Math.round(element.naturalHeight * scale)))
  const ctx = canvas.getContext('2d')
  ctx.drawImage(element, 0, 0, w, h)
  const image = ctx.getImageData(0, 0, w, h)
  if (!removeEdgeColor(image.data, w, h)) throw new Error('No uniform background')
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

export function constrain(object, area) {
  if (!object) return
  object.setCoords()
  const bounds = object.getBoundingRect()
  const ratio = Math.min(1, area.width / bounds.width, area.height / bounds.height)
  if (ratio < 1) object.set({ scaleX: object.scaleX * ratio, scaleY: object.scaleY * ratio })
  object.setCoords()
  const { width, height } = object.getBoundingRect()
  const clamp = (value, min, max) => Math.min(max, Math.max(value, min))
  object.set({
    left: clamp(object.left, area.x + width / 2, area.x + area.width - width / 2),
    top: clamp(object.top, area.y + height / 2, area.y + area.height - height / 2),
  })
  object.setCoords()
}
