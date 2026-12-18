'use client'

import { useEffect, useRef, useState } from 'react'

const visitedCounts = new Set<string>()

/** Animate the initial dashboard counters with Spring's power3.out timing. */
export function AnimatedDashboardCount({ name, value }: { name: string; value: number }) {
  const [display, setDisplay] = useState(value)
  const current = useRef(value)
  const firstVisit = useRef<boolean | null>(null)
  const previousValue = useRef(value)

  useEffect(() => {
    if (firstVisit.current === null) {
      firstVisit.current = !visitedCounts.has(name)
      visitedCounts.add(name)
    }
    const changed = previousValue.current !== value
    previousValue.current = value
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || (!firstVisit.current && !changed)) {
      current.current = value
      setDisplay(value)
      return
    }

    const from = changed ? current.current : 0
    current.current = from
    setDisplay(from)
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / 1400))
      const next = from + (value - from) * (1 - Math.pow(1 - progress, 4))
      current.current = next
      setDisplay(Math.round(next))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [name, value])

  return <><span aria-hidden="true">{display}</span><span className="sr-only">{value}</span></>
}
