'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Apply the shared entrance to cards on pages without their own entrance. */
export function ReferencePageMotion({ children, stagger = 70 }: { children: ReactNode; stagger?: number }) {
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const container = root.current
    if (!container) return
    const seen = new WeakSet<HTMLElement>()
    const apply = () => {
      const cards = Array.from(container.querySelectorAll<HTMLElement>('.content-card, [data-spring-panel]'))
        .filter(card => !card.closest('[aria-busy="true"], [role="dialog"], dialog, [hidden]')
          && !card.parentElement?.closest('.content-card')
          && card.getClientRects().length > 0)
        .filter(card => !seen.has(card))
      cards.forEach((card, index) => {
        seen.add(card)
        card.style.setProperty('--spring-card-delay', `${Math.min(index, 8) * stagger}ms`)
        card.setAttribute('data-spring-card', '')
      })
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(container, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [stagger])

  return <div ref={root} className="spring-page-view">{children}</div>
}
