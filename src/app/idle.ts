// Scheduling helpers that keep non-critical startup work (service-worker
// registration, the lazy supabase-js chunk) away from the first paint.

/** Run fn on the next frame after the current one is painted. Returns a cancel fn. */
export function afterFirstPaint(fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(fn, 0)
  })
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}

/**
 * Run fn after the window 'load' event + delayMs, when the browser is idle
 * (Safari has no requestIdleCallback: a short timeout instead). Returns a cancel fn.
 */
export function whenIdle(fn: () => void, delayMs = 0): () => void {
  let cancelled = false
  let idle: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const runIdle = () => {
    if (cancelled) return
    if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(fn, { timeout: 3000 })
    else timer = setTimeout(fn, 200)
  }
  const schedule = () => {
    if (cancelled) return
    timer = setTimeout(runIdle, delayMs)
  }
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true })
  return () => {
    cancelled = true
    window.removeEventListener('load', schedule)
    if (idle !== undefined) cancelIdleCallback(idle)
    clearTimeout(timer)
  }
}
