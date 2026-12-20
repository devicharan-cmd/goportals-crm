'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Apply the shared entrance to cards on pages without their own entrance. */
export function ReferencePageMotion({ children, stagger = 60, directoryDelay = 0 }: { children: ReactNode; stagger?: number; directoryDelay?: number }) {
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const container = root.current
    if (!container) return
    const seen = new WeakSet<HTMLElement>()
    const apply = () => {
      const cards = Array.from(container.querySelectorAll<HTMLElement>('.content-card, [data-spring-panel]'))
        .filter(card => !card.closest('[aria-busy="true"], [role="dialog"], dialog, [hidden]')
          && !card.closest('[data-spring-tab-stage]')
          && !card.hasAttribute('data-spring-report-section')
          && !card.hasAttribute('data-spring-card')
          && !card.parentElement?.closest('.content-card')
          && !card.closest('[data-spring-directory]')
          && !card.querySelector('[data-spring-directory]')
          && card.getClientRects().length > 0)
        .filter(card => !seen.has(card))
      cards.forEach((card, index) => {
        seen.add(card)
        card.style.setProperty('--spring-card-delay', `${index * stagger}ms`)
        card.setAttribute('data-spring-card', '')
      })
      container.querySelectorAll<HTMLElement>('[data-spring-directory]').forEach(directory => {
        Array.from(directory.children).forEach((element, index) => {
          if (!(element instanceof HTMLElement) || seen.has(element)) return
          seen.add(element)
          element.style.setProperty('--spring-directory-delay', `${directoryDelay + index * 35}ms`)
          element.setAttribute('data-spring-directory-item', '')
        })
      })
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(container, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [stagger, directoryDelay])

  return <div ref={root} className="spring-page-view">{children}</div>
}
