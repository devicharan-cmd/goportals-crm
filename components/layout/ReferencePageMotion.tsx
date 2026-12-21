'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'

/** Apply the shared entrance to cards on pages without their own entrance. */
export function ReferencePageMotion({ children, stagger = 60, directoryDelay = 0 }: { children: ReactNode; stagger?: number; directoryDelay?: number }) {
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const container = root.current
    if (!container) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return
    const easing = getComputedStyle(container).getPropertyValue('--spring-power3-out').trim() || 'cubic-bezier(.165, .84, .44, 1)'
    const seen = new WeakSet<HTMLElement>()
    const animations = new Set<Animation>()
    const enter = (element: HTMLElement, distance: number, duration: number, delay: number) => {
      seen.add(element)
      const animation = element.animate(
        [{ opacity: 0, transform: `translate3d(0, ${distance}px, 0)` }, { opacity: 1, transform: 'translate3d(0, 0, 0)' }],
        { duration, delay, easing, fill: 'backwards' },
      )
      animations.add(animation)
      animation.onfinish = () => animations.delete(animation)
    }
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
        enter(card, 18, 600, index * stagger)
      })
      container.querySelectorAll<HTMLElement>('[data-spring-directory]').forEach(directory => {
        Array.from(directory.children).forEach((element, index) => {
          if (!(element instanceof HTMLElement) || seen.has(element)) return
          enter(element, 10, 450, directoryDelay + index * 35)
        })
      })
    }
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(container, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      animations.forEach(animation => animation.cancel())
    }
  }, [stagger, directoryDelay])

  return <div ref={root} className="spring-page-view">{children}</div>
}
