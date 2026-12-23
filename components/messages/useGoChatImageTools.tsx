'use client'

import { useEffect, useRef, useState, type PointerEvent as PointerEvent } from 'react'
import { decodeMarkupImage, drawMarkup, exportMarkups, createMark, IMAGE_COLORS, type ImageTool, type Mark, type Box, type Shape } from '@/lib/gochat/image-markup'
import { GoChatMarkupControls } from './GoChatMarkupControls'
import { GoChatEditorEmojiPicker } from './GoChatEditorEmojiPicker'

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
type Handle = typeof handles[number] | 'move' | 'draw' | 'rotate'

export function useGoChatImageTools(file: File, onCommit: (file: File) => void) {
  const [mark, setMark] = useState<Mark | null>(null)
  const markRef = useRef<Mark | null>(null)
  const [base, setBase] = useState<File | null>(null)
  const parked = useRef<Mark[]>([])
  const [layers, setLayers] = useState<Mark[]>([])
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [picker, setPicker] = useState(false)
  const [editingText, setEditingText] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const history = useRef<Mark[]>([])
  const index = useRef(0)
  const drag = useRef<{ id: number; handle: Handle; x: number; y: number; before: Mark } | null>(null)
  const [revision, setRevision] = useState(0)
  function update(next: Mark, record = true) {
    markRef.current = next
    setMark(next)
    if (record) {
      history.current = [...history.current.slice(0, index.current + 1), next]
      index.current = history.current.length - 1
      setRevision(v => v + 1)
    }
  }
  function patch(values: Partial<Mark>) {
    if (markRef.current) update({ ...markRef.current, ...values })
  }
  function clearActive() {
    markRef.current = null; setMark(null); setBase(null); setImage(null)
    setPicker(false); setEditingText(false); drag.current = null
    history.current = []; index.current = 0; setRevision(v => v + 1)
  }
  function cancel() {
    parked.current = []; setLayers([]); clearActive()
  }
  function hasContent(current: Mark) {
    return current.tool === 'paint' ? current.strokes.length > 0
      : current.tool === 'text' || current.tool === 'emoji' ? !!current.text.trim() : true
  }
  function park() {
    const current = markRef.current
    if (current && hasContent(current)) {
      parked.current = [...parked.current, current]
      setLayers(parked.current)
    }
    markRef.current = null; setMark(null); setPicker(false); setEditingText(false); drag.current = null
    history.current = []; indexRefReset()
  }
  function activateLayer(index: number) {
    const selected = parked.current[index]
    if (!selected) return
    const current = markRef.current
    const next = parked.current.filter((_, i) => i !== index)
    if (current && hasContent(current)) next.push(current)
    parked.current = next; setLayers(next)
    markRef.current = selected; setMark(selected)
    history.current = [selected]; indexRefReset()
    setPicker(false); setEditingText(false)
  }
  function indexRefReset() {
    index.current = 0; setRevision(v => v + 1)
  }
  function removeActive() {
    if (parked.current.length) {
      markRef.current = null
      activateLayer(parked.current.length - 1)
    } else cancel()
  }
  async function finish() {
    const current = markRef.current
    const source = base ?? file
    const marks = [...parked.current, ...(current && hasContent(current) ? [current] : [])]
    const result = marks.length ? await exportMarkups(source, marks) : source
    if (marks.length) onCommit(result)
    cancel()
    return result
  }
  async function output() {
    const current = markRef.current
    const marks = [...parked.current, ...(current && hasContent(current) ? [current] : [])]
    return marks.length ? exportMarkups(base ?? file, marks) : base ?? file
  }
  async function open(tool: ImageTool, source = file, shape?: Shape) {
    if (markRef.current) park()
    const next = createMark(tool)
    if (source !== base) setImage(null)
    next.color = IMAGE_COLORS[0]
    if (shape) next.shape = shape
    if (tool === 'text') next.box = { x: .35, y: .44, w: .3, h: .12 }
    if (tool === 'emoji') next.box = { x: .43, y: .4, w: .14, h: .2 }
    if (tool === 'blur') next.box = { x: .32, y: .34, w: .36, h: .32 }
    if (tool === 'emoji') next.text = ''
    setBase(source); markRef.current = next; setMark(next)
    history.current = [next]; index.current = 0; setRevision(v => v + 1)
    setPicker(tool === 'emoji'); setEditingText(tool === 'text')
  }
  useEffect(() => {
    if (!base) return
    let active = true
    void decodeMarkupImage(base).then(value => { if (active) setImage(value) }).catch(() => { if (active) setImage(null) })
    return () => { active = false }
  }, [base])
  useEffect(() => {
    if (!image || !mark || !canvas.current) return
    const el = canvas.current
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight))
    const w = Math.max(1, Math.round(image.naturalWidth * scale))
    const h = Math.max(1, Math.round(image.naturalHeight * scale))
    if (el.width !== w) el.width = w
    if (el.height !== h) el.height = h
    const ctx = el.getContext('2d')
    if (ctx) {
      drawMarkup(ctx, image, createMark('paint'), w, h)
      ;[...layers, mark].forEach(item => drawMarkup(ctx, image, item, w, h, true))
    }
  }, [image, mark, layers])
  useEffect(() => {
    if (!mark) return
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault(); event.stopImmediatePropagation()
      if (document.querySelector('[data-gochat-panel-open]')) document.dispatchEvent(new Event('gochat-close-editor-panel'))
      else if (picker) setPicker(false)
      else removeActive()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  function step(direction: -1 | 1) {
    const next = index.current + direction
    if (next < 0 || next >= history.current.length) return false
    index.current = next; update(history.current[next], false)
    setRevision(v => v + 1)
    return true
  }
  function start(e: PointerEvent<HTMLDivElement>, handle: Handle) {
    const current = markRef.current
    if (!current || !layer.current) return
    e.preventDefault(); e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const rect = layer.current.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = (e.clientX - rect.left) / rect.width, y = (e.clientY - rect.top) / rect.height
    drag.current = { id: e.pointerId, handle, x, y, before: current }
    if (handle === 'draw') update({ ...current, strokes: [...current.strokes, { color: current.color, width: current.width, points: [{ x, y }] }] }, false)
    else if (editingText) setEditingText(false)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current, rect = layer.current?.getBoundingClientRect()
    if (!d || d.id !== e.pointerId || !rect?.width || !rect.height || !markRef.current) return
    const x = clamp((e.clientX - rect.left) / rect.width, 0, 1), y = clamp((e.clientY - rect.top) / rect.height, 0, 1)
    if (d.handle === 'draw') {
      const current = markRef.current, strokes = [...current.strokes], last = strokes[strokes.length - 1]
      if (last) { strokes[strokes.length - 1] = { ...last, points: [...last.points, { x, y }] }; update({ ...current, strokes }, false) }
      return
    }
    const b = d.before.box, dx = x - d.x, dy = y - d.y
    if (d.handle === 'rotate') {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2
      const angle = Math.atan2((y - cy) * rect.height, (x - cx) * rect.width)
      const initial = Math.atan2((d.y - cy) * rect.height, (d.x - cx) * rect.width)
      update({ ...d.before, rotation: (d.before.rotation ?? 0) + angle - initial }, false)
      return
    }
    let box: Box = { ...b }
    if (d.handle === 'move') box = { ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) }
    else {
      const minW = Math.min(1, 16 / rect.width), minH = Math.min(1, 16 / rect.height)
      let l = b.x, t = b.y, r = b.x + b.w, bottom = b.y + b.h
      if (d.handle.includes('w')) l = clamp(l + dx, 0, r - minW)
      if (d.handle.includes('e')) r = clamp(r + dx, l + minW, 1)
      if (d.handle.includes('n')) t = clamp(t + dy, 0, bottom - minH)
      if (d.handle.includes('s')) bottom = clamp(bottom + dy, t + minH, 1)
      box = { x: l, y: t, w: r - l, h: bottom - t }
    }
    update({ ...d.before, box }, false)
  }
  function end() {
    if (!drag.current || !markRef.current) return
    const before = drag.current.before, after = markRef.current
    drag.current = null
    if (before !== after) update(after)
  }
  const overlay = mark && <div ref={layer} className="absolute inset-0 touch-none"
    onPointerDown={e => { if (mark.tool === 'paint') start(e, 'draw') }}
    onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
    <canvas ref={canvas} className="gochat-image-markup-canvas pointer-events-none absolute inset-0 h-full w-full"/>
    {layers.map((item, i) => item.tool !== 'paint' && <div key={i}
      className="absolute cursor-move"
      style={{ left: item.box.x * 100 + '%', top: item.box.y * 100 + '%',
        width: item.box.w * 100 + '%', height: item.box.h * 100 + '%' }}
      onPointerDown={e => { e.preventDefault(); e.stopPropagation(); activateLayer(i) }}/>)}
    {mark.tool !== 'paint' && mark.tool !== 'filter' && (mark.tool !== 'emoji' || mark.text) &&
      <div className="absolute border border-[#1daa61]" style={{ left: mark.box.x * 100 + '%', top: mark.box.y * 100 + '%',
        width: mark.box.w * 100 + '%', height: mark.box.h * 100 + '%', cursor: 'move', transform: `rotate(${mark.rotation ?? 0}rad)` }}
        onPointerDown={e => start(e, 'move')} onDoubleClick={() => { if (mark.tool === 'text') setEditingText(true) }}>
        {mark.tool === 'text' && editingText && <textarea autoFocus aria-label="Image text" placeholder="Type something"
          value={mark.text} onPointerDown={e => e.stopPropagation()} onBlur={() => setEditingText(false)}
          onChange={e => patch({ text: e.target.value })}
          className="absolute inset-0 h-full w-full resize-none bg-transparent text-center text-transparent caret-black outline-none placeholder:text-[#667781]"/>}
        <div className="absolute left-1/2 top-[-24px] flex h-6 w-6 -translate-x-1/2 items-center justify-center"
          style={{ cursor: 'grab' }} onPointerDown={e => start(e, 'rotate')}>
          <span className="h-3 w-3 rounded-full border border-black bg-white"/>
        </div>
        {handles.map(h => <div key={h} onPointerDown={e => start(e, h)} className="absolute flex h-6 w-6 items-center justify-center"
          style={{ left: h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%', top: h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%',
            transform: 'translate(-50%, -50%)', cursor: h + '-resize' }}><span className="h-3 w-3 rounded-full border border-black bg-white"/></div>)}
      </div>}
  </div>
  const controls = mark && <GoChatMarkupControls key={mark.tool} mark={mark} patch={patch} remove={removeActive}
    editText={() => setEditingText(true)} chooseEmoji={() => setPicker(!picker)}/>
  const emojiPicker = mark?.tool === 'emoji' && picker && <GoChatEditorEmojiPicker onSelect={text => {
    patch({ text }); setPicker(false)
  }}/>
  return { mark, open, finish, output, cancel, step, overlay, controls, emojiPicker, revision,
    canUndo: index.current > 0, canRedo: index.current < history.current.length - 1 }
}
