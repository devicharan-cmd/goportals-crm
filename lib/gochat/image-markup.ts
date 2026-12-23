export type ImageTool = 'filter' | 'paint' | 'text' | 'shapes' | 'blur' | 'emoji'
export type Shape = 'rectangle' | 'ellipse' | 'line' | 'arrow'
export type Point = { x: number; y: number }
export type Box = Point & { w: number; h: number }
export type Stroke = { points: Point[]; color: string; width: number }
export type Mark = {
  tool: ImageTool; box: Box; color: string; width: number; strokes: Stroke[]
  shape: Shape; text: string; font: string; align: CanvasTextAlign
  background: boolean; pixelate: boolean; strength: number; filter: string
  rotation?: number
}

export const IMAGE_FILTERS = [
  { name: 'None', css: 'none' },
  { name: 'Pop', css: 'saturate(1.5) contrast(1.12)' },
  { name: 'B&W', css: 'grayscale(1) contrast(1.12)' },
  { name: 'Cool', css: 'saturate(.85) sepia(.12) hue-rotate(165deg)' },
  { name: 'Chrome', css: 'contrast(1.35) saturate(1.2)' },
  { name: 'Film', css: 'sepia(.3) contrast(.9) saturate(.8)' },
] as const
export const IMAGE_COLORS = ['#434343', '#9da0a9', '#ffffff', '#33ceff', '#64dc2f', '#bd73ff', '#f49226', '#ff4a4a']
export const IMAGE_FONTS = [
  { name: 'Sans Serif', css: 'Arial, sans-serif' },
  { name: 'Serif', css: 'Georgia, serif' },
  { name: 'Neon', css: '"Brush Script MT", cursive' },
  { name: 'Bryndan Write', css: '"Comic Sans MS", cursive' },
  { name: 'Oswald', css: '"Arial Narrow", sans-serif' },
]
export function createMark(tool: ImageTool): Mark {
  return { tool, box: { x: .35, y: .35, w: .3, h: .3 }, color: '#ffffff', width: 2,
    strokes: [], shape: 'rectangle', text: '', font: IMAGE_FONTS[0].css, align: 'center',
    background: false, pixelate: true, strength: 50, filter: 'none' }
}

export async function decodeMarkupImage(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally { URL.revokeObjectURL(url) }
}

export function drawMarkup(ctx: CanvasRenderingContext2D, image: HTMLImageElement, mark: Mark, w: number, h: number, overlay = false) {
  if (!overlay) {
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    if (mark.tool === 'filter') ctx.filter = mark.filter
    ctx.drawImage(image, 0, 0, w, h)
    ctx.restore()
  }
  const unit = Math.min(w, h)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = mark.color
  ctx.fillStyle = mark.color
  ctx.lineWidth = unit * (.002 + mark.width * .002)
  const { x, y, w: bw, h: bh } = mark.box
  const left = x * w, top = y * h, width = bw * w, height = bh * h
  if (mark.rotation) {
    ctx.translate(left + width / 2, top + height / 2)
    ctx.rotate(mark.rotation)
    ctx.translate(-left - width / 2, -top - height / 2)
  }
  if (mark.tool === 'paint') {
    for (const stroke of mark.strokes) {
      if (!stroke.points.length) continue
      ctx.strokeStyle = stroke.color
      ctx.fillStyle = stroke.color
      ctx.lineWidth = unit * (.002 + stroke.width * .002)
      const first = stroke.points[0]
      ctx.beginPath()
      if (stroke.points.length === 1) {
        ctx.arc(first.x * w, first.y * h, ctx.lineWidth / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.moveTo(first.x * w, first.y * h)
        stroke.points.slice(1).forEach(p => ctx.lineTo(p.x * w, p.y * h))
        ctx.stroke()
      }
    }
  } else if (mark.tool === 'shapes') {
    ctx.beginPath()
    if (mark.shape === 'rectangle') ctx.rect(left, top, width, height)
    else if (mark.shape === 'ellipse') ctx.ellipse(left + width / 2, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
    else {
      ctx.moveTo(left, top + height)
      ctx.lineTo(left + width, top)
      if (mark.shape === 'arrow') {
        const angle = Math.atan2(-height, width), length = Math.min(width, height) * .3
        ctx.moveTo(left + width - length * Math.cos(angle - Math.PI / 6), top - length * Math.sin(angle - Math.PI / 6))
        ctx.lineTo(left + width, top)
        ctx.lineTo(left + width - length * Math.cos(angle + Math.PI / 6), top - length * Math.sin(angle + Math.PI / 6))
      }
    }
    ctx.stroke()
  } else if (mark.tool === 'text' || mark.tool === 'emoji') {
    const value = mark.tool === 'emoji' ? mark.text : mark.text
    const fontSize = Math.max(1, Math.min(height * .7, width / Math.max(1, mark.tool === 'emoji' ? 1 : Math.min(value.length * .55, 12))))
    ctx.font = `${fontSize}px ${mark.tool === 'emoji' ? 'sans-serif' : mark.font}`
    ctx.textAlign = mark.align
    ctx.textBaseline = 'middle'
    if (mark.background && value) {
      ctx.fillStyle = mark.color
      ctx.fillRect(left, top, width, height)
      ctx.fillStyle = mark.color === '#ffffff' ? '#242626' : '#ffffff'
    }
    const tx = mark.align === 'left' ? left : mark.align === 'right' ? left + width : left + width / 2
    const lines = value.split('\n')
    lines.forEach((line, i) => ctx.fillText(line, tx, top + height / 2 + (i - (lines.length - 1) / 2) * fontSize * 1.1, width))
  } else if (mark.tool === 'blur') {
    const source = document.createElement('canvas')
    source.width = w
    source.height = h
    source.getContext('2d')?.drawImage(ctx.canvas, 0, 0)
    ctx.beginPath()
    ctx.rect(left, top, width, height)
    ctx.clip()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (mark.pixelate) {
      const small = document.createElement('canvas')
      const block = Math.max(2, unit * (.004 + mark.strength / 2500))
      small.width = Math.max(1, Math.round(w / block))
      small.height = Math.max(1, Math.round(h / block))
      small.getContext('2d')?.drawImage(source, 0, 0, small.width, small.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small, 0, 0, w, h)
    } else {
      ctx.filter = `blur(${Math.max(1, unit * mark.strength / 3000)}px)`
      ctx.drawImage(source, 0, 0, w, h)
    }
  }
  ctx.restore()
}

export async function exportMarkup(file: File, mark: Mark) {
  return exportMarkups(file, [mark])
}

export async function exportMarkups(file: File, marks: Mark[]) {
  const image = await decodeMarkupImage(file)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Image editing is unavailable in this browser.')
  ctx.drawImage(image, 0, 0)
  marks.forEach(mark => drawMarkup(ctx, image, mark, canvas.width, canvas.height, true))
  const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('Could not prepare the image.')), type, .95,
  ))
  if (blob.size > 25 * 1024 ** 2) throw new Error('The edited image exceeds the 25 MB limit.')
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + (type === 'image/jpeg' ? '.jpg' : '.png'), { type, lastModified: Date.now() })
}
