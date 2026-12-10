import type { ChartPoint } from './useChart'

interface ChartTooltipProps {
  point: ChartPoint
  /** Anchor in px relative to the chart box. */
  x: number
  y: number
  width: number
  format(value: number): string
}

export function ChartTooltip({ point, x, y, width, format }: ChartTooltipProps) {
  const left = Math.min(width - 70, Math.max(70, x))
  return (
    <div className="ui-chart-tip" style={{ left, top: y }}>
      <b>{point.value === null ? '—' : format(point.value)}</b>
      <span>{point.label}</span>
      {point.detail && <span>{point.detail}</span>}
    </div>
  )
}
