'use client'

import { useEffect, useRef, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { IMAGE_COLORS, IMAGE_FONTS, type Mark } from '@/lib/gochat/image-markup'

const colorNames = ['Black', 'Gray', 'White', 'Blue', 'Green', 'Purple', 'Orange', 'Red']
const widths = [1, 2, 4, 7]

export function GoChatMarkupControls({ mark, patch, remove, editText, chooseEmoji }: {
  mark: Mark; patch: (value: Partial<Mark>) => void; remove: () => void
  editText: () => void; chooseEmoji: () => void
}) {
  const [panel, setPanel] = useState<'color' | 'width' | 'font' | 'blur' | null>(null)
  const controls = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!panel) return
    const outside = (event: PointerEvent) => {
      if (!controls.current?.contains(event.target as Node)) setPanel(null)
    }
    const close = () => setPanel(null)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('gochat-close-editor-panel', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('gochat-close-editor-panel', close)
    }
  }, [panel])
  const toggle = (next: typeof panel) => setPanel(old => old === next ? null : next)
  const colorButton = (color: string, i: number) => <button key={color} type="button"
    className="gochat-palette-button" aria-label={colorNames[i]} aria-pressed={mark.color === color}
    onClick={() => { patch({ color }); setPanel(null) }}>
    <span style={{ backgroundColor: color }} className={color === '#ffffff' ? 'gochat-palette-white' : ''}/>
  </button>
  const widthButtons = widths.map((width, i) => <button key={width} type="button"
    className="gochat-palette-button" aria-label={'Stroke size ' + width} aria-pressed={mark.width === width}
    onClick={() => { patch({ width }); setPanel(null) }}>
    <span className="gochat-stroke-dot" style={{ width: 8 + i * 4, height: 8 + i * 4 }}/>
  </button>)
  const palette = <div className="gochat-markup-palette">
    {IMAGE_COLORS.map(colorButton)}
    <button type="button" aria-label="Custom color" className="gochat-palette-toggle" onClick={() => toggle('color')}>
      <ChevronUp size={20}/>
    </button>
    {panel === 'color' && <div className="gochat-markup-popover gochat-color-popover">
      <input type="color" aria-label="Choose custom color" value={mark.color}
        onChange={e => patch({ color: e.target.value })}/>
      <input aria-label="Hex color" defaultValue={mark.color} key={mark.color}
        onBlur={e => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) patch({ color: e.target.value }) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}/>
    </div>}
  </div>
  const compactColor = <div className="gochat-markup-palette">
    <button type="button" className="gochat-palette-toggle" aria-label="Color palette" onClick={() => toggle('color')}>
      <span className="gochat-current-color" style={{ backgroundColor: mark.color }}/><ChevronDown size={20}/>
    </button>
    {panel === 'color' && <div className="gochat-markup-popover gochat-compact-palette">{IMAGE_COLORS.map(colorButton)}
      <input type="color" aria-label="Custom color" value={mark.color} onChange={e => patch({ color: e.target.value })}/>
    </div>}
  </div>
  return <div ref={controls} className="gochat-markup-controls" data-gochat-panel-open={panel ? true : undefined}>
    {mark.tool === 'paint' && <>{palette}<div className="gochat-markup-widths">{widthButtons}</div></>}
    {mark.tool === 'shapes' && <>{compactColor}
      <div className="gochat-markup-palette">
        <button type="button" className="gochat-palette-toggle" aria-label="Stroke size" onClick={() => toggle('width')}>
          <span className="gochat-current-stroke"/><ChevronUp size={20}/>
        </button>
        {panel === 'width' && <div className="gochat-markup-popover gochat-compact-palette">{widthButtons}</div>}
      </div>
    </>}
    {mark.tool === 'text' && <>{palette}
      <div className="gochat-markup-palette">
        <button type="button" className="gochat-palette-toggle gochat-font-toggle" onClick={() => toggle('font')}>
          <span className="gochat-current-color" style={{ backgroundColor: mark.color }}>A</span>
          {IMAGE_FONTS.find(font => font.css === mark.font)?.name ?? 'Sans Serif'} <ChevronUp size={20}/>
        </button>
        {panel === 'font' && <div className="gochat-markup-popover gochat-font-popover">
          {IMAGE_FONTS.map(font => <button type="button" key={font.name} aria-pressed={mark.font === font.css}
            style={{ fontFamily: font.css }} onClick={() => patch({ font: font.css })}>{font.name}</button>)}
          <div className="gochat-font-align">
            {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([align, Icon]) =>
              <button type="button" key={align} aria-label={'Align ' + align} aria-pressed={mark.align === align}
                onClick={() => patch({ align })}><Icon size={20}/></button>)}
          </div>
        </div>}
      </div>
      <button type="button" className="gochat-palette-toggle" aria-pressed={mark.background}
        onClick={() => patch({ background: !mark.background })}>
        <span className="gochat-current-color" style={{ backgroundColor: mark.color }}/> Background
      </button>
      <button type="button" className="sr-only" onClick={editText}>Edit text</button>
    </>}
    {mark.tool === 'blur' && <>
      <div className="gochat-markup-palette">
        <button type="button" className="gochat-palette-toggle" aria-label="Blur mode" onClick={() => toggle('blur')}>
          <span className="gochat-blur-pattern"/><ChevronUp size={20}/>
        </button>
        {panel === 'blur' && <div className="gochat-markup-popover gochat-compact-palette">
          <button type="button" onClick={() => { patch({ pixelate: true }); setPanel(null) }}>Pixelate</button>
          <button type="button" onClick={() => { patch({ pixelate: false }); setPanel(null) }}>Blur</button>
        </div>}
      </div>
      <input type="range" className="gochat-blur-range" min="1" max="100" aria-label="Blur strength"
        value={mark.strength} onChange={e => patch({ strength: +e.target.value })}/>
      <span>{mark.strength}</span>
    </>}
    {mark.tool === 'emoji' && <button type="button" className="gochat-palette-toggle" onClick={chooseEmoji}>Choose emoji</button>}
    {mark.tool !== 'paint' && <button type="button" aria-label="Delete" className="gochat-markup-delete" onClick={remove}><Trash2 size={24}/></button>}
  </div>
}
