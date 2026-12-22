'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

type Panel = 'inbox' | 'chat' | 'group' | 'details'
type Snapshot = { panel: Panel; content: ReactNode }
const depth: Record<Panel, number> = { inbox: 0, chat: 1, group: 2, details: 3 }

export function ChatPanelTransition({ panel, children }: { panel: Panel; children: ReactNode }) {
  const previous = useRef<Snapshot>({ panel, content: children })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [transition, setTransition] = useState<(Snapshot & { direction: 'forward' | 'back' }) | null>(null)
  const groupTransition = transition !== null && (depth[panel] >= 2 || depth[transition.panel] >= 2)

  useLayoutEffect(() => {
    if (previous.current.panel !== panel) {
      if (timer.current) clearTimeout(timer.current)
      const direction = depth[panel] > depth[previous.current.panel] ? 'forward' : 'back'
      setTransition({ ...previous.current, direction })
      timer.current = setTimeout(() => setTransition(null), 320)
    }
    previous.current = { panel, content: children }
  }, [panel, children])

  useLayoutEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  return <div className="gochat-panel-viewport">
    {transition && <div
      key={transition.panel}
      ref={element => { if (element) element.inert = true }}
      aria-hidden="true"
      className={`gochat-panel-layer ${groupTransition ? `gochat-panel-out-group-${transition.direction}` : `gochat-panel-out-${transition.direction}`}`}
    >{transition.content}</div>}
    <div key={panel} className={`gochat-panel-layer ${groupTransition ? `gochat-panel-in-group-${transition?.direction}` : transition?.direction === 'forward' ? 'gochat-panel-in-forward' : ''}`}>
      {children}
    </div>
  </div>
}
