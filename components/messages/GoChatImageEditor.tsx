'use client'

import NextImage from 'next/image'

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { GoChatEditorIcon } from './GoChatEditorIcon'
import { useGoChatImageTools } from './useGoChatImageTools'
import { GoChatImageFilters } from './GoChatImageFilters'
import { ArrowUpRight, Circle, Minus, Square } from 'lucide-react'
import { createMark, exportMarkup, type ImageTool, type Shape } from '@/lib/gochat/image-markup'

type Rect = { x: number; y: number; w: number; h: number }
type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const full: Rect = { x: 0, y: 0, w: 1, h: 1 }
const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

async function loadImage(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally { URL.revokeObjectURL(url) }
}

async function transformImage(file: File, crop: Rect = full, rotation = 0, png = false) {
  const image = await loadImage(file)
  const sx = Math.round(crop.x * image.naturalWidth)
  const sy = Math.round(crop.y * image.naturalHeight)
  const sw = Math.max(1, Math.min(image.naturalWidth - sx, Math.round(crop.w * image.naturalWidth)))
  const sh = Math.max(1, Math.min(image.naturalHeight - sy, Math.round(crop.h * image.naturalHeight)))
  const canvas = document.createElement('canvas')
  canvas.width = rotation ? sh : sw
  canvas.height = rotation ? sw : sh
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Image editing is unavailable in this browser.')
  if (rotation) {
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate(rotation * Math.PI / 2)
    ctx.drawImage(image, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
  } else ctx.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh)
  const type = png || file.type !== 'image/jpeg' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    value => value ? resolve(value) : reject(new Error('Could not prepare the image.')), type, 0.95,
  ))
  if (blob.size > 25 * 1024 ** 2) throw new Error('The edited image exceeds the 25 MB limit.')
  const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/jpeg' ? '.jpg' : '.png')
  return new File([blob], name, { type, lastModified: Date.now() })
}

export function GoChatImageEditor({ file, canUndo, canRedo, cropping, onCropping, onEditing, onCommit, onUndo, onRedo, onClose }: {
  file: File; original: File; canUndo: boolean; canRedo: boolean; cropping: boolean
  onCropping: (value: boolean) => void; onCommit: (file: File) => void
  onEditing: (value: boolean) => void
  onUndo: () => void; onRedo: () => void; onClose: () => void
}) {
  const [url, setUrl] = useState('')
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [crop, setCrop] = useState<Rect>(full)
  const [cropHistory, setCropHistory] = useState<Rect[]>([full])
  const [cropIndex, setCropIndex] = useState(0)
  const cropRef = useRef<Rect>(full)
  const cropBase = useRef(file)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const emojiTrigger = useRef<HTMLButtonElement>(null)
  const tools = useGoChatImageTools(file, onCommit, emojiTrigger)
  const [filterOpen, setFilterOpen] = useState(false)
  const [shapeMenu, setShapeMenu] = useState(false)
  const shapeMenuRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!shapeMenu) return
    const outside = (event: globalThis.PointerEvent) => {
      if (!shapeMenuRef.current?.contains(event.target as Node)) setShapeMenu(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setShapeMenu(false) }
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('keydown', escape, true)
    }
  }, [shapeMenu])
  const [filterHistory, setFilterHistory] = useState<string[]>(['none'])
  const [filterIndex, setFilterIndex] = useState(0)
  const filter = filterHistory[filterIndex]
  const editing = !!tools.mark || filterOpen || filter !== 'none'
  useEffect(() => { onEditing(editing) }, [editing, onEditing])
  const stage = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; handle: Handle; x: number; y: number; crop: Rect } | null>(null)
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    setNatural({ w: 0, h: 0 })
    return () => URL.revokeObjectURL(next)
  }, [file])
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const scale = natural.w && natural.h ? Math.max(0, Math.min((size.w - 40) / natural.w, (size.h - 40) / natural.h)) : 0
  const width = natural.w * scale
  const height = natural.h * scale
  const changed = crop.x > 0.0001 || crop.y > 0.0001 || crop.w < 0.9999 || crop.h < 0.9999
  function updateCrop(next: Rect) {
    cropRef.current = next
    setCrop(next)
  }
  function resetCrop(next: Rect = full) {
    updateCrop(next)
    setCropHistory([next])
    setCropIndex(0)
  }
  function finishDrag() {
    if (!drag.current) return
    const before = drag.current.crop, after = cropRef.current
    drag.current = null
    if (Math.abs(before.x - after.x) + Math.abs(before.y - after.y) + Math.abs(before.w - after.w) + Math.abs(before.h - after.h) < 0.0001) return
    setCropHistory(old => [...old.slice(0, cropIndex + 1), after])
    setCropIndex(cropIndex + 1)
  }
  function step(direction: -1 | 1) {
    if (tools.mark) { tools.step(direction); return }
    if (filterOpen || (filterHistory.length > 1 && !cropping)) {
      const next = filterIndex + direction
      if (next >= 0 && next < filterHistory.length) setFilterIndex(next)
      return
    }
    const next = cropIndex + direction
    if (cropping && next >= 0 && next < cropHistory.length) {
      updateCrop(cropHistory[next])
      setCropIndex(next)
    } else {
      resetCrop()
      if (direction < 0) onUndo()
      else onRedo()
    }
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setNotice('')
    try { await action() } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not edit the image.') }
    finally { setBusy(false) }
  }
  async function leaveTool() {
    let next = file
    if (cropping) {
      if (changed) { next = await transformImage(file, crop); onCommit(next) }
      resetCrop(); onCropping(false)
    }
    if (tools.mark) next = await tools.finish()
    setFilterOpen(false)
    return next
  }
  function selectTool(name: ImageTool | 'crop', shape?: Shape) {
    setShapeMenu(false)
    if (name === 'emoji' && tools.mark?.tool === 'emoji') {
      tools.toggleEmojiPicker()
      return
    }
    const active = !shape && (name === 'crop' ? cropping : name === 'filter' ? filterOpen : name === 'paint' && tools.mark?.tool === name)
    void run(async () => {
      if (tools.mark && name !== 'crop' && name !== 'filter' && !active) {
        await tools.open(name, file, shape)
        return
      }
      let next = await leaveTool()
      if (active) return
      if (filter !== 'none') {
        next = await exportMarkup(next, { ...createMark('filter'), filter })
        onCommit(next)
        setFilterHistory(['none']); setFilterIndex(0)
      }
      if (name === 'crop') { cropBase.current = next; resetCrop(); onCropping(true) }
      else if (name === 'filter') setFilterOpen(true)
      else await tools.open(name, next, shape)
    })
  }
  async function finish() {
    await run(async () => {
      const next = await leaveTool()
      if (filter !== 'none') {
        onCommit(await exportMarkup(next, { ...createMark('filter'), filter }))
      }
      setFilterHistory(['none']); setFilterIndex(0)
    })
  }
  function changeFilter(next: string) {
    if (next === filter) return
    setFilterHistory(old => [...old.slice(0, filterIndex + 1), next])
    setFilterIndex(filterIndex + 1)
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || tools.mark) return
      if (!cropping && !filterOpen && filter === 'none') return
      event.preventDefault(); event.stopImmediatePropagation()
      if (cropping) { resetCrop(); onCropping(false) }
      else if (filterOpen) setFilterOpen(false)
      else { setFilterHistory(['none']); setFilterIndex(0) }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  function rotate(direction: number) {
    void run(async () => {
      const next = await transformImage(file, full, direction)
      const c = cropRef.current
      resetCrop(direction > 0
        ? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w }
        : { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w })
      onCommit(next)
    })
  }
  function start(event: ReactPointerEvent<HTMLDivElement>, handle: Handle) {
    if (busy) return
    event.preventDefault(); event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, handle, x: event.clientX, y: event.clientY, crop }
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    const bounds = frame.current?.getBoundingClientRect()
    if (!d || d.id !== event.pointerId || !bounds?.width || !bounds.height) return
    const dx = (event.clientX - d.x) / bounds.width
    const dy = (event.clientY - d.y) / bounds.height
    const c = d.crop
    if (d.handle === 'move') { updateCrop({ ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) }); return }
    const minX = Math.min(1, 12 / bounds.width), minY = Math.min(1, 12 / bounds.height)
    let l = c.x, t = c.y, r = c.x + c.w, b = c.y + c.h
    if (d.handle.includes('w')) l = clamp(l + dx, 0, r - minX)
    if (d.handle.includes('e')) r = clamp(r + dx, l + minX, 1)
    if (d.handle.includes('n')) t = clamp(t + dy, 0, b - minY)
    if (d.handle.includes('s')) b = clamp(b + dy, t + minY, 1)
    updateCrop({ x: l, y: t, w: r - l, h: b - t })
  }
  const output = async () => {
    const next = tools.mark ? await tools.output() : cropping && changed ? await transformImage(file, crop) : file
    return filter === 'none' ? next : exportMarkup(next, { ...createMark('filter'), filter })
  }
  const filterStep = filterOpen || (filterHistory.length > 1 && !cropping && !tools.mark)
  const canStepBack = tools.mark ? tools.canUndo : filterStep ? filterIndex > 0 : !canUndo && cropping ? cropIndex > 0 : canUndo || (cropping && cropIndex > 0)
  const canStepForward = tools.mark ? tools.canRedo : filterStep ? filterIndex < filterHistory.length - 1 : canRedo || (cropping && cropIndex < cropHistory.length - 1)
  const editorTools: { name: ImageTool; label: string }[] = [
    { name: 'filter', label: 'Filter' }, { name: 'paint', label: 'Paint' },
    { name: 'shapes', label: 'Shapes' },
    { name: 'blur', label: 'Blur' }, { name: 'emoji', label: 'Emoji' },
  ]
  const tool = 'gochat-image-action flex h-10 w-10 shrink-0 items-center justify-center @max-[560px]:h-9 @max-[560px]:w-9 disabled:opacity-40'
  return <>
    <div className="gochat-image-tools flex h-[60px] shrink-0 items-center justify-between px-4 @max-[560px]:h-auto @max-[560px]:min-h-[60px] @max-[560px]:flex-wrap @max-[560px]:py-1">
      <div className="flex items-center">
        <button type="button" aria-label="Close selection" className="gochat-image-action gochat-image-history-action flex h-8 w-8 items-center justify-center !rounded-full" onClick={onClose}><GoChatEditorIcon name="close" size={20}/></button>
        <button type="button" aria-label="Undo" disabled={!canStepBack || busy} onClick={() => step(-1)} className="gochat-image-action gochat-image-history-action flex h-8 w-8 items-center justify-center !rounded-full disabled:opacity-40"><GoChatEditorIcon name="undo" size={20}/></button>
        <button type="button" aria-label="Redo" disabled={!canStepForward || busy} onClick={() => step(1)} className="gochat-image-action gochat-image-history-action flex h-8 w-8 items-center justify-center !rounded-full disabled:opacity-40"><GoChatEditorIcon name="redo" size={20}/></button>
      </div>
      <div className="gochat-image-tool-group flex min-w-0 items-center gap-2 @max-[560px]:order-3 @max-[560px]:w-full @max-[560px]:justify-center @max-[560px]:gap-0.5">
        <span className="gochat-image-tooltip-wrap">
        <button type="button" aria-label="Crop and rotate" aria-pressed={cropping} disabled={busy}
          onClick={() => selectTool('crop')} className={`${tool} !rounded-full`}><GoChatEditorIcon name="crop"/></button>
        <span className="gochat-image-tooltip" aria-hidden="true">Crop and rotate</span></span>
        {editorTools.map(({ name, label }) => name === 'shapes' ? <span key={name} ref={shapeMenuRef} className="gochat-image-tooltip-wrap">
          <button type="button" aria-label={label} aria-expanded={shapeMenu} disabled={busy}
            className={`${tool} !rounded-full`} onClick={() => setShapeMenu(!shapeMenu)}><GoChatEditorIcon name="shapes"/></button>
          {shapeMenu && <span className="gochat-shape-menu" role="group" aria-label="Choose shape">
            {([['rectangle', Square], ['ellipse', Circle], ['line', Minus], ['arrow', ArrowUpRight]] as const).map(([shape, Icon]) =>
              <button type="button" key={shape} aria-label={shape} onClick={() => selectTool('shapes', shape)}><Icon size={36}/></button>)}
          </span>}
          <span className="gochat-image-tooltip" aria-hidden="true">Shapes</span>
          </span> : <span key={name} className="gochat-image-tooltip-wrap"><button ref={name === 'emoji' ? emojiTrigger : undefined} type="button" aria-label={label}
          data-gochat-emoji-trigger={name === 'emoji' ? true : undefined}
          aria-pressed={name === 'filter' ? filterOpen : tools.mark?.tool === name} disabled={busy} className={`${tool} !rounded-full`}
          onClick={() => selectTool(name)}><GoChatEditorIcon name={name}/></button>
          <span className="gochat-image-tooltip" aria-hidden="true">{label}</span></span>)}
      </div>
      <div className="flex items-center">
        {(cropping || editing) && <button type="button" disabled={busy} onClick={() => void finish()} className="gochat-image-action h-10 min-w-[59px] px-2 text-[15px] leading-[15px]">Done</button>}
        <button type="button" title="Copy" aria-label="Copy" disabled={busy} className={tool} onClick={() => void run(async () => {
          if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Image copying is unavailable in this browser.')
          const png = await transformImage(await output(), full, 0, true)
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
          setNotice('Image copied')
        })}><GoChatEditorIcon name="copy"/></button>
        <button type="button" title="Download" aria-label="Download" disabled={busy} className={tool} onClick={() => void run(async () => {
          const result = await output()
          const link = document.createElement('a'), href = URL.createObjectURL(result)
          link.href = href; link.download = result.name; link.click()
          window.setTimeout(() => URL.revokeObjectURL(href), 1000)
        })}><GoChatEditorIcon name="download"/></button>
      </div>
    </div>
    {filterOpen && <GoChatImageFilters file={file} value={filter} onChange={changeFilter}/>}
    <div ref={stage} className="gochat-image-stage relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
      {url && <div ref={frame} className="gochat-image-frame relative shrink-0"
        style={{ width: width || undefined, height: height || undefined, '--gochat-preview-filter': filter } as CSSProperties}>
        <NextImage src={url} alt={file.name} width={width || 1} height={height || 1} unoptimized draggable={false} onLoad={e => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => setNotice('This image could not be opened for editing.')} className="block select-none" style={{ width: width || 1, height: height || 1, filter }}/>
        {!cropping && width > 0 && tools.overlay}
        {cropping && width > 0 && <>
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]"
              style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}/>
          </div>
          <div className="absolute touch-none border border-white"
            style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`, overflow: 'visible' }}
            onPointerDown={e => start(e, 'move')} onPointerMove={move} onPointerUp={finishDrag} onPointerCancel={finishDrag}>
            {handles.map(h => <div key={h} aria-hidden="true" onPointerDown={e => start(e, h)}
              className="absolute flex h-6 w-6 touch-none items-center justify-center"
              style={{ left: h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%', top: h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%', transform: 'translate(-50%, -50%)', cursor: h + '-resize' }}>
              <span className="h-3 w-3 rounded-full border border-black bg-white"/>
            </div>)}
          </div>
        </>}
      </div>}
      {notice && <div role="status" className="absolute bottom-2 rounded bg-[#242626] px-3 py-1 text-xs text-white">{notice}</div>}
    </div>
    {tools.controls}
    {tools.emojiPicker}
    {cropping && <div className="gochat-image-rotate-tools flex h-[80px] shrink-0 items-center justify-center gap-4">
      <button type="button" title="Rotate left" aria-label="Rotate left" disabled={busy} className={tool} onClick={() => rotate(-1)}><GoChatEditorIcon name="rotateLeft"/></button>
      <button type="button" title="Rotate right" aria-label="Rotate right" disabled={busy} className={tool} onClick={() => rotate(1)}><GoChatEditorIcon name="rotateRight"/></button>
      <button type="button" disabled={busy} className="gochat-image-action h-10 min-w-[62px] px-2 text-[15px] leading-[15px] disabled:opacity-40" onClick={() => {
        resetCrop()
        if (file !== cropBase.current) onCommit(cropBase.current)
      }}>Reset</button>
    </div>}
  </>
}
