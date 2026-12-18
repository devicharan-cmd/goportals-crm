'use client'

import type { ReactNode } from 'react'
import { useSlidingTabPill } from '@/lib/use-sliding-tab-pill'

export function SlidingTabGroup({ active, className, children, label }: {
  active: string
  className: string
  children: ReactNode
  label?: string
}) {
  const { containerRef, pill } = useSlidingTabPill(active)
  return (
    <div ref={containerRef} className={`spring-tab-group relative ${className}`} data-pill-ready={pill ? '' : undefined}
      role={label ? 'tablist' : undefined} aria-label={label}>
      {pill && <span aria-hidden="true" className="sliding-tab-pill sliding-tab-pill-blue"
        style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.width, height: pill.height }} />}
      {children}
    </div>
  )
}
