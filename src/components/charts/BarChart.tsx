import { useId } from 'react'
import { ChartTooltip } from './ChartTooltip'
import { labelStride, useActiveIndex, useElementWidth, type ChartPoint } from './useChart'

interface BarChartProps {
  bars: ChartPoint[]
  ariaLabel: string
  height?: number
  /** Top of the Y axis; defaults to 1 (shares). */
  max?: number
  ticks?: number[]
  format?(value: number): string
}

const PAD = { top: 14, right: 8, bottom: 26, left: 38 }
const pct = (v: number) => `${Math.round(v * 100)}%`

/** Responsive SVG bar chart with tooltips on hover / tap / arrow keys. */
export function BarChart({ bars, ariaLabel, height = 200, max = 1, ticks = [0, 0.5, 1], format = pct }: BarChartProps) {
  const gradientId = useId()
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const innerW = Math.max(10, width - PAD.left - PAD.right)
  const innerH = height - PAD.top - PAD.bottom
  const slot = innerW / Math.max(1, bars.length)
  const barW = Math.min(32, slot * 0.62)
  const cx = (i: number) => PAD.left + slot * (i + 0.5)
  const y = (v: number) => PAD.top + innerH * (1 - Math.min(v, max) / (max || 1))
  const { active, handlers } = useActiveIndex(bars.length, (px) => Math.floor((px - PAD.left) / slot))
  const stride = labelStride(bars.length, innerW, 48)

  return (
    <div ref={ref} className="ui-chart">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} {...handlers}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--pink)" />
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
        {bars.map((b, i) => {
          const top = y(b.value ?? 0)
          const h = Math.max(3, PAD.top + innerH - top)
          return (
            <g key={i}>
              <rect
                className={i === active ? 'ui-chart-bar is-active' : 'ui-chart-bar'}
                x={cx(i) - barW / 2}
                y={PAD.top + innerH - h}
                width={barW}
                height={h}
                rx={Math.min(8, barW / 2)}
                fill={`url(#${gradientId})`}
              />
              {(i % stride === 0 || i === bars.length - 1) && (
                <text className="ui-chart-xlabel" x={cx(i)} y={height - 6} textAnchor="middle">
                  {b.label}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {active !== null && (
        <ChartTooltip point={bars[active]} x={cx(active)} y={y(bars[active].value ?? 0)} width={width} format={format} />
      )}
    </div>
  )
}
