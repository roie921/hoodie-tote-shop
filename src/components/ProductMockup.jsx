import { getMockupImage } from '../utils/mockups'
export default function ProductMockup({ category, color, side = 'front', overlay, alt }) {
  return (
    <div className="relative aspect-6/7 w-full">
      <img
        loading="lazy"
        src={getMockupImage(category, side, color)}
        alt={alt}
        className="absolute inset-0 h-full w-full object-contain"
      />
      {overlay && <img src={overlay} alt="" className="absolute inset-0 h-full w-full" />}
    </div>
  )
}
