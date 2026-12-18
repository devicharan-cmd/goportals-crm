'use client'

import { useCallback, useLayoutEffect, useState } from 'react'

type PillPosition = { x: number; y: number; width: number; height: number }

export function useSlidingTabPill(activeValue: string) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const containerRef = useCallback((node: HTMLDivElement | null) => {
    setContainer(node)
    if (!node) setPill(null)
  }, [])
  const [pill, setPill] = useState<PillPosition | null>(null)

  useLayoutEffect(() => {
    if (!container) return
    const sync = () => {
      const active = Array.from(container.querySelectorAll<HTMLElement>('[data-pill-value]'))
        .find(item => item.dataset.pillValue === activeValue)
      if (!active) return
      setPill(previous => {
        const next = { x: active.offsetLeft, y: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight }
        return previous && Object.keys(next).every(key => previous[key as keyof PillPosition] === next[key as keyof PillPosition])
          ? previous : next
      })
    }
    sync()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    observer?.observe(container)
    Array.from(container.querySelectorAll<HTMLElement>('[data-pill-value]')).forEach(item => observer?.observe(item))
    window.addEventListener('resize', sync)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [activeValue, container])

  return { containerRef, pill }
}
