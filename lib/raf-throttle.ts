/**
 * Limits visual event work (scroll/resize positioning) to one update per
 * browser paint. It keeps overlays aligned without repeatedly forcing layout
 * during a single scroll frame.
 */
type RafThrottled<T extends unknown[]> = ((...args: T) => void) & { cancel: () => void }

export function rafThrottle<T extends unknown[]>(callback: (...args: T) => void): RafThrottled<T> {
  let frame: number | null = null
  let latestArgs: T | null = null

  const throttled = ((...args: T) => {
    latestArgs = args
    if (frame !== null) return

    frame = window.requestAnimationFrame(() => {
      frame = null
      const pendingArgs = latestArgs
      latestArgs = null
      if (pendingArgs) callback(...pendingArgs)
    })
  }) as RafThrottled<T>

  throttled.cancel = () => {
    if (frame !== null) window.cancelAnimationFrame(frame)
    frame = null
    latestArgs = null
  }

  return throttled
}
