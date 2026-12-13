export const CANVAS_WIDTH = 600
export const CANVAS_HEIGHT = 700
const areas = {
  hoodie: [
    [340, 215, 92, 90],
    [178, 236, 244, 218],
  ],
  't-shirt': [
    [336, 191, 112, 105],
    [166, 150, 268, 264],
  ],
  polo: [
    [336, 198, 109, 96],
    [175, 135, 250, 270],
  ],
  tote: [
    [193, 389, 214, 226],
    [193, 389, 214, 226],
  ],
}
export function getPrintArea(category, side) {
  const [x, y, width, height] = areas[category][Number(side === 'back')]
  return { x, y, width, height }
}
export function getMockupImage(category, side, color) {
  return `/images/shop/${category}-${color}${category === 'tote' ? '' : '-' + side}.webp`
}
