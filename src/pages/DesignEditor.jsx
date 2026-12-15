import { useAuth, useDesigns, useProducts } from '../hooks/store'
import { persistDesign } from '../utils/savedDesigns'
import { useUI } from '../hooks/useUI'
import { constrain, cutout } from '../utils/artwork'
import { Upload, Eraser, LoaderCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Canvas, FabricImage } from 'fabric'
import Notice from '../components/Notice'
import ProductMockup from '../components/ProductMockup'
import ProductOptions from '../components/ProductOptions'
import AddToCartButton from '../components/AddToCartButton'
import useProductOptions, { buildOptionsQuery } from '../hooks/useProductOptions'
import { CANVAS_HEIGHT, CANVAS_WIDTH, getMockupImage, getPrintArea } from '../utils/mockups'
import { primaryButton, secondaryButton } from '../utils/styles'

const SIDES = [{ id: 'front' }, { id: 'back' }]

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml']
const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB

function isAllowedFile(file) {
  if (ALLOWED_TYPES.includes(file.type)) return true
  // Some browsers leave the type empty, so check the file extension too.
  return file.type === '' && /\.(png|jpe?g|svg)$/i.test(file.name)
}

// Makes the selection handles easier to see and use.
function styleObject(object) {
  object.set({
    cornerSize: 12,
    touchCornerSize: 28,
    transparentCorners: false,
    cornerColor: '#228B22',
    cornerStyle: 'circle',
    borderColor: '#228B22',
    padding: 4,
  })
  // Only the corner handles are used, so the image keeps its proportions.
  object.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
  object.setCoords()
}

// Converts any angle to the range -180..180 for the rotation slider.
function normalizeAngle(angle) {
  const value = ((angle % 360) + 360) % 360
  return Math.round(value > 180 ? value - 360 : value)
}

// Exports only the uploaded images as a transparent PNG (no product mockup).
function exportSide(canvas, multiplier) {
  if (!canvas || canvas.getObjects().length === 0) return null
  return canvas.toDataURL({ format: 'png', multiplier })
}

// Finds the product from the URL, then shows the editor.
function DesignEditor() {
  const { t } = useUI()
  const { user } = useAuth()
  const { productId } = useParams()
  const { getProductById, loading } = useProducts()
  const product = getProductById(productId)

  if (loading) return <main className="mx-auto max-w-7xl px-6 py-24">{t('loading')}</main>

  if (!product) {
    return (
      <main className="mx-auto max-w-7xl px-6 py-24 text-center">
        <h1 className="text-3xl font-semibold">{t('Бүтээгдэхүүн олдсонгүй', 'Product not found')}</h1>
        <Link to="/products" className={`mt-8 inline-block ${primaryButton}`}>
          {t('Бүтээгдэхүүн рүү буцах', 'Back to product')}
        </Link>
      </main>
    )
  }

  return <DesignEditorContent key={product.id + (user?.id || '')} product={product} />
}

function DesignEditorContent({ product }) {
  const { t } = useUI()
  const [action, setAction] = useState(null)
  const working = action !== null
  const [searchParams] = useSearchParams()
  const options = useProductOptions(product, {
    colorId: searchParams.get('color'),
    size: searchParams.get('size'),
    quantity: searchParams.get('quantity'),
  })
  const { designs, saveDesign } = useDesigns()
  const { user } = useAuth()
  const canPersist = user && product.dbId && !product.preview

  const [activeSide, setActiveSide] = useState('front')
  const [notice, setNotice] = useState(null)
  const [selected, setSelected] = useState(null) // { width, angle } or null
  const [previews, setPreviews] = useState({ front: null, back: null })

  const stageRef = useRef(null) // the box that is measured for responsive size
  const canvasLayerRef = useRef(null) // Fabric canvases are added in here
  const fileInputRef = useRef(null)
  const canvasesRef = useRef({}) // { front: Canvas, back: Canvas }
  const hostsRef = useRef({}) // { front: div, back: div }
  const initialDesignRef = useRef(designs[product.id]) // design saved before opening

  // Updates the live preview images from both canvases.
  const refreshPreviews = useCallback(() => {
    const { front, back } = canvasesRef.current
    if (!front || !back) return
    setPreviews({ front: exportSide(front, 0.5), back: exportSide(back, 0.5) })
  }, [])

  // Create the two Fabric canvases (front and back) once.
  useEffect(() => {
    const layer = canvasLayerRef.current
    const stage = stageRef.current
    const created = {}
    const hosts = {}
    const state = { cancelled: false }

    SIDES.forEach(({ id }) => {
      const host = document.createElement('div')
      const element = document.createElement('canvas')
      host.appendChild(element)
      layer.appendChild(host)
      hosts[id] = host

      const canvas = new Canvas(element, {
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        selection: false,
        selectionKey: null,
        preserveObjectStacking: true,
      })

      const syncSelection = () => {
        const object = canvas.getActiveObject()
        setSelected(
          object
            ? { width: Math.round(object.getScaledWidth()), angle: normalizeAngle(object.angle) }
            : null,
        )
      }

      const fit = ({ target }) => constrain(target, getPrintArea(product.category, id))
      for (const event of ['object:moving', 'object:scaling', 'object:rotating', 'object:modified'])
        canvas.on(event, fit)
      canvas.on('selection:created', syncSelection)
      canvas.on('selection:updated', syncSelection)
      canvas.on('selection:cleared', () => setSelected(null))
      canvas.on('object:scaling', syncSelection)
      canvas.on('object:rotating', syncSelection)
      canvas.on('object:modified', () => {
        syncSelection()
        refreshPreviews()
      })
      canvas.on('object:added', refreshPreviews)
      canvas.on('object:removed', refreshPreviews)

      created[id] = canvas
    })

    canvasesRef.current = created
    hostsRef.current = hosts

    // Keep the canvases the same size as the product box (CSS size only).
    const applySize = () => {
      const width = Math.min(stage.clientWidth, CANVAS_WIDTH)
      const height = (width * CANVAS_HEIGHT) / CANVAS_WIDTH
      Object.values(created).forEach((canvas) => {
        canvas.setDimensions({ width: `${width}px`, height: `${height}px` }, { cssOnly: true })
      })
    }
    applySize()
    const observer = new ResizeObserver(applySize)
    observer.observe(stage)

    // Restore a design that was saved earlier.
    const savedJson = initialDesignRef.current ? initialDesignRef.current.json : null
    if (savedJson) {
      SIDES.forEach(({ id }) => {
        if (!savedJson[id]) return
        created[id]
          .loadFromJSON(savedJson[id])
          .then(() => {
            if (state.cancelled) return
            created[id].getObjects().forEach((object) => {
              styleObject(object)
              constrain(object, getPrintArea(product.category, id))
            })
            created[id].requestRenderAll()
            refreshPreviews()
          })
          .catch(() => {
            if (!state.cancelled) {
              setNotice({
                type: 'error',
                text: ['Хадгалсан загварыг ачаалж чадсангүй.', 'Could not restore design.'],
              })
            }
          })
      })
    }

    return () => {
      state.cancelled = true
      observer.disconnect()
      Object.values(created).forEach((canvas) => {
        const result = canvas.dispose()
        if (result && result.catch) result.catch(() => {})
      })
      Object.values(hosts).forEach((host) => host.remove())
      canvasesRef.current = {}
      hostsRef.current = {}
    }
  }, [refreshPreviews, product.category])

  // Show only the canvas of the active side.
  useEffect(() => {
    Object.entries(hostsRef.current).forEach(([id, host]) => {
      host.style.display = id === activeSide ? 'block' : 'none'
    })
    Object.values(canvasesRef.current).forEach((canvas) => {
      canvas.discardActiveObject()
      canvas.requestRenderAll()
    })
  }, [activeSide])

  const getActiveCanvas = () => canvasesRef.current[activeSide]

  // ---------- Upload ----------

  const addImageToCanvas = async (dataUrl) => {
    const canvas = getActiveCanvas()
    if (!canvas) return
    setAction('upload')
    try {
      const image = await FabricImage.fromURL(dataUrl)
      if (canvas !== canvasesRef.current[activeSide]) return
      if (!image.width || !image.height) {
        throw new Error('Image has no size')
      }

      // Fit the image inside the print area and place it in the center.
      const area = getPrintArea(product.category, activeSide)
      const scale = Math.min((area.width * 0.7) / image.width, (area.height * 0.7) / image.height)
      image.set({
        scaleX: scale,
        scaleY: scale,
        originX: 'center',
        originY: 'center',
        left: area.x + area.width / 2,
        top: area.y + area.height / 2,
      })
      styleObject(image)

      canvas.add(image)
      canvas.setActiveObject(image)
      canvas.requestRenderAll()
      setNotice({ type: 'success', text: ['Зураг амжилттай орууллаа.', 'Image added.'] })
    } catch {
      setNotice({
        type: 'error',
        text: ['Зургийг уншиж чадсангүй. Өөр зураг сонгоно уу.', 'Could not read this image.'],
      })
    } finally {
      setAction(null)
    }
  }

  const handleFileChange = (event) => {
    const file = event.target.files && event.target.files[0]
    event.target.value = '' // allows choosing the same file again
    if (!file) return

    if (!isAllowedFile(file)) {
      setNotice({
        type: 'error',
        text: ['Зөвхөн PNG, JPG эсвэл SVG форматын зураг оруулна уу.', 'Use a PNG, JPG or SVG file.'],
      })
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setNotice({
        type: 'error',
        text: ['Зургийн хэмжээ 5 МБ-аас хэтрэхгүй байх ёстой.', 'Maximum file size is 5 MB.'],
      })
      return
    }

    const reader = new FileReader()
    reader.onload = () => addImageToCanvas(reader.result)
    reader.onerror = () => {
      setNotice({
        type: 'error',
        text: ['Зургийг уншиж чадсангүй. Өөр зураг сонгоно уу.', 'Could not read this image.'],
      })
    }
    reader.readAsDataURL(file)
  }

  const removeBackground = async () => {
    const canvas = getActiveCanvas()
    const object = canvas?.getActiveObject()
    if (!object || working) return
    setAction('cutout')
    try {
      const source = cutout(object.getElement())
      const width = object.getScaledWidth()
      await object.setSrc(source)
      object.scale(width / object.width)
      styleObject(object)
      canvas.fire('object:modified', { target: object })
      canvas.requestRenderAll()
      setNotice({ type: 'success', text: ['Дэвсгэрийг арилгалаа.', 'Background removed.'] })
    } catch {
      setNotice({
        type: 'error',
        text: ['Нэг өнгийн дэвсгэртэй зураг сонгоно уу.', 'Use an image with a solid background.'],
      })
    } finally {
      setAction(null)
    }
  }

  const handleScaleChange = (event) => {
    const canvas = getActiveCanvas()
    const object = canvas && canvas.getActiveObject()
    if (!object) return

    const scale = Number(event.target.value) / object.width
    object.set({ scaleX: scale, scaleY: scale })
    object.setCoords()
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target: object })
  }

  const handleRotateChange = (event) => {
    const canvas = getActiveCanvas()
    const object = canvas && canvas.getActiveObject()
    if (!object) return

    object.set({ angle: Number(event.target.value) })
    object.setCoords()
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target: object })
  }

  const handleDelete = () => {
    const canvas = getActiveCanvas()
    if (!canvas) return
    const objects = canvas.getActiveObjects()
    if (objects.length === 0) return

    objects.forEach((object) => canvas.remove(object))
    canvas.discardActiveObject()
    canvas.requestRenderAll()
    setNotice({ type: 'success', text: ['Зураг устгагдлаа.', 'Image removed.'] })
  }

  // ---------- Reset, save, add to cart ----------

  const handleReset = () => {
    Object.values(canvasesRef.current).forEach((canvas) => {
      canvas.discardActiveObject()
      canvas.clear()
      canvas.requestRenderAll()
    })
    setSelected(null)
    refreshPreviews()
    setNotice({ type: 'success', text: ['Загвар шинэчлэгдлээ.', 'Design reset.'] })
  }

  const buildDesign = () => {
    const { front, back } = canvasesRef.current
    return {
      json: { front: front.toJSON(), back: back.toJSON() },
      images: { front: exportSide(front, 1), back: exportSide(back, 1) },
    }
  }

  const handleSave = async () => {
    const design = buildDesign()
    if (!design.images.front && !design.images.back)
      return setNotice({ type: 'error', text: ['Эхлээд зураг оруулна уу.', 'Upload an image first.'] })
    saveDesign(product.id, design)
    if (!canPersist)
      return setNotice({ type: 'success', text: ['Загвар түр хадгалагдлаа.', 'Design saved for this visit.'] })
    setAction('save')
    try {
      await persistDesign(user.id, product.dbId, options, design.images, canvasesRef.current)
      setNotice({ type: 'success', saved: true, text: ['Загварыг бүртгэлд хадгаллаа.', 'Design saved to your account.'] })
    } catch {
      setNotice({ type: 'error', text: ['Загварыг бүртгэлд хадгалж чадсангүй. Дахин оролдоно уу.', 'Could not save to your account. Try again.'] })
    } finally {
      setAction(null)
    }
  }

  const handleAdded = (design) => {
    saveDesign(product.id, design)
    setNotice(null)
  }

  // ---------- Layout ----------

  const area = getPrintArea(product.category, activeSide)
  const guideStyle = {
    left: `${(area.x / CANVAS_WIDTH) * 100}%`,
    top: `${(area.y / CANVAS_HEIGHT) * 100}%`,
    width: `${(area.width / CANVAS_WIDTH) * 100}%`,
    height: `${(area.height / CANVAS_HEIGHT) * 100}%`,
  }

  return (
    <main className="wrap py-8">
      <Link
        to={`/products/${product.id}?${buildOptionsQuery(options)}`}
        className="text-sm text-stone transition hover:text-ink"
      >
        ← {t('Бүтээгдэхүүн рүү буцах', 'Back to product')}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold">{t('Загвар засварлагч', 'Design studio')}</h1>
      <p className="mt-1 text-stone">{product.name}</p>

      <div className="mt-4">
        <Notice key={notice?.text[0]} notice={notice && { ...notice, text: t(...notice.text) }} />
      </div>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Editor canvas */}
        <div>
          <div className="mb-4 flex gap-3">
            {SIDES.map((side) => (
              <button
                key={side.id}
                type="button"
                onClick={() => setActiveSide(side.id)}
                className="chip"
                aria-pressed={side.id === activeSide}
              >
                {t(side.id)}
              </button>
            ))}
          </div>

          <div ref={stageRef} className="relative mx-auto aspect-6/7 w-full max-w-150 studio">
            <img
              src={getMockupImage(product.category, activeSide, options.colorId)}
              alt={`${product.name}, ${t(activeSide)}`}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            />
            <div
              className="pointer-events-none absolute border-dashed border-2 border-[#228B22] shadow-[0_0_0_1px_#ffffff99]"
              style={guideStyle}
            />
            <div ref={canvasLayerRef} className="absolute inset-0" />
          </div>
          <p className="mx-auto mt-3 max-w-150 text-sm text-stone">
            {product.category === 'tote'
              ? t('Цүнхний гол хэсэг', 'Center of the bag')
              : activeSide === 'front'
                ? t('Зүүн энгэр', 'Left chest')
                : t('Нурууны дээд хэсэг', 'Upper back')}{' '}
            ·{' '}
            {t('Тасархай хүрээн дотор зургаа чирж байрлуулна уу.', 'Drag within the dashed print area.')}
          </p>
        </div>

        {/* Controls */}
        <div className="space-y-5 panel min-w-0">
          <div>
            <h2 className="font-medium">{t('Зураг', 'Artwork')}</h2>
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={working}
              onClick={() => fileInputRef.current.click()}
              className={`mt-3 ${secondaryButton}`}
            >
              {action === 'upload' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Upload />}
              {action === 'upload' ? t('Зураг оруулж байна…', 'Loading image…') : t('Зураг оруулах', 'Upload image')}
            </button>
            <p className="mt-2 text-sm text-stone">
              {t('PNG, JPG эсвэл SVG, 5 МБ хүртэл.', 'PNG, JPG or SVG up to 5 MB.')}
            </p>
          </div>

          <div>
            <h2 className="font-medium">{t('Тохируулах', 'Adjust')}</h2>
            {!selected && (
              <p className="mt-2 text-sm text-stone">
                {t('Тохируулахын тулд зургаа сонгоно уу.', 'Select an image to adjust it.')}
              </p>
            )}

            <label className="mt-4 block text-sm">
              {t('Хэмжээ', 'Scale')}
              <input
                type="range"
                min="1"
                max={area.width}
                value={selected ? Math.min(selected.width, CANVAS_WIDTH) : 20}
                disabled={!selected || working}
                onChange={handleScaleChange}
                className="mt-2 w-full accent-[#228b22] disabled:opacity-40"
              />
            </label>

            <label className="mt-4 block text-sm">
              {t('Эргүүлэх', 'Rotate')}
              <input
                type="range"
                min="-180"
                max="180"
                value={selected ? selected.angle : 0}
                disabled={!selected || working}
                onChange={handleRotateChange}
                className="mt-2 w-full accent-[#228b22] disabled:opacity-40"
              />
            </label>

            <button
              type="button"
              onClick={handleDelete}
              disabled={!selected || working}
              className={`mt-4 ${secondaryButton}`}
            >
              {t('remove')}
            </button>
            <button
              className="more mt-3 w-full"
              disabled={!selected || working}
              onClick={removeBackground}
            >
              {action === 'cutout' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Eraser />}
              {action === 'cutout'
                ? t('Дэвсгэрийг арилгаж байна…', 'Removing background…')
                : t('Нэг өнгийн дэвсгэр арилгах', 'Remove solid background')}
            </button>
          </div>

          <div>
            <h2 className="mb-4 font-medium">{t('Сонголт', 'Options')}</h2>
            <ProductOptions product={product} options={options} />
          </div>

          <div>
            <h2 className="font-medium">{t('Урьдчилан харах', 'Preview')}</h2>
            <div className="mt-3 grid grid-cols-2 gap-4">
              {SIDES.map((side) => (
                <div
                  key={side.id}
                  className="rounded-xl bg-[var(--studio)] text-black p-3 text-center text-sm"
                >
                  <ProductMockup
                    category={product.category}
                    color={options.colorId}
                    side={side.id}
                    overlay={previews[side.id]}
                    alt={t(side.id)}
                  />
                  <span className="mt-2 block">{t(side.id)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <AddToCartButton product={product} options={options} getDesign={buildDesign}
              onAdded={handleAdded} disabled={working} className={primaryButton} />
            <button type="button" disabled={working} onClick={handleSave} className={secondaryButton}>
              {action === 'save' && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {action === 'save'
                ? t('Загварыг хадгалж байна…', 'Saving design…')
                : canPersist ? t('Загвар хадгалах', 'Save design') : t('Загварыг түр хадгалах', 'Save for this visit')}
            </button>
            {notice?.saved && <Link className="more self-center" to="/profile/designs">{t('designs')} →</Link>}
            <button type="button" disabled={working} onClick={handleReset} className={secondaryButton}>
              {t('Хоёр талыг цэвэрлэх', 'Clear both sides')}
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}

export default DesignEditor
