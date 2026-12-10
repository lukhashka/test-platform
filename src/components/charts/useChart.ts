import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

export interface ChartPoint {
  label: string
  value: number | null
  /** Extra line in the tooltip, e.g. "12 відповідей". */
  detail?: string
}

/** Width of a container element, kept in sync with ResizeObserver. */
export function useElementWidth<T extends HTMLElement>(fallback = 320) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setWidth(el.clientWidth || fallback)
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width || fallback))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fallback])
  return { ref, width }
}

/**
 * Hover / tap / arrow-key selection of a data index.
 * `indexAt` maps an x coordinate inside the SVG to an index.
 */
export function useActiveIndex(count: number, indexAt: (x: number) => number) {
  const [active, setActive] = useState<number | null>(null)
  const clamp = (i: number) => Math.min(count - 1, Math.max(0, i))
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setActive(clamp(indexAt(e.clientX - box.left)))
  }
  return {
    active: active !== null && active < count ? active : null,
    handlers: {
      tabIndex: 0,
      onPointerMove: pick,
      onPointerDown: pick,
      onPointerLeave: (e: PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === 'mouse') setActive(null)
      },
      onBlur: () => setActive(null),
      onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const step = e.key === 'ArrowLeft' ? -1 : 1
        setActive((i) => clamp(i === null ? (step > 0 ? 0 : count - 1) : i + step))
      },
    },
  }
}

/** How many x-axis labels fit, keeping first and last. */
export function labelStride(count: number, innerWidth: number, minGap = 56): number {
  const fit = Math.max(2, Math.floor(innerWidth / minGap))
  return Math.max(1, Math.ceil((count - 1) / (fit - 1)))
}
