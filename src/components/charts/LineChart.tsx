import { useId } from 'react'
import { ChartTooltip } from './ChartTooltip'
import { labelStride, useActiveIndex, useElementWidth, type ChartPoint } from './useChart'

interface LineChartProps {
  points: ChartPoint[]
  ariaLabel: string
  height?: number
  /** Y range; defaults to 0..1. */
  min?: number
  max?: number
  /** Y gridlines (values in the min..max range). */
  ticks?: number[]
  format?(value: number): string
}

const PAD = { top: 14, right: 12, bottom: 26, left: 38 }
const pct = (v: number) => `${Math.round(v * 100)}%`

/** Responsive SVG line chart; null values are skipped (the line bridges gaps). */
export function LineChart({
  points,
  ariaLabel,
  height = 200,
  min = 0,
  max = 1,
  ticks = [0, 0.5, 1],
  format = pct,
}: LineChartProps) {
  const gradientId = useId()
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const innerW = Math.max(10, width - PAD.left - PAD.right)
  const innerH = height - PAD.top - PAD.bottom
  const step = points.length > 1 ? innerW / (points.length - 1) : 0
  const x = (i: number) => PAD.left + (points.length > 1 ? i * step : innerW / 2)
  const y = (v: number) => PAD.top + innerH * (1 - (v - min) / (max - min || 1))
  const { active, handlers } = useActiveIndex(points.length, (px) => Math.round((px - PAD.left) / (step || 1)))

  const defined = points.flatMap((p, i) => (p.value === null ? [] : [{ i, v: p.value }]))
  const line = defined.map((d, k) => `${k ? 'L' : 'M'}${x(d.i)},${y(d.v)}`).join(' ')
  const area =
    defined.length > 1
      ? `${line} L${x(defined.at(-1)!.i)},${y(min)} L${x(defined[0].i)},${y(min)} Z`
      : ''
  const stride = labelStride(points.length, innerW)
  const activePoint = active === null ? null : points[active]

  return (
    <div ref={ref} className="ui-chart">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} {...handlers}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t} className="ui-chart-grid">
            <line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
              {format(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % stride === 0 || i === points.length - 1 ? (
            <text key={i} className="ui-chart-xlabel" x={x(i)} y={height - 6} textAnchor="middle">
              {p.label}
            </text>
          ) : null,
        )}
        {area && <path d={area} fill={`url(#${gradientId})`} />}
        {defined.length > 1 && <path className="ui-chart-line" d={line} />}
        {activePoint && <line className="ui-chart-cursor" x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={PAD.top + innerH} />}
        {defined.map((d) => (
          <circle key={d.i} className="ui-chart-dot" cx={x(d.i)} cy={y(d.v)} r={d.i === active ? 5 : 3} />
        ))}
      </svg>
      {activePoint && (
        <ChartTooltip
          point={activePoint}
          x={x(active!)}
          y={activePoint.value === null ? PAD.top + innerH / 2 : y(activePoint.value)}
          width={width}
          format={format}
        />
      )}
    </div>
  )
}
