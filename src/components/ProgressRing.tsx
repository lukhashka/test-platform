import { useId, type ReactNode } from 'react'

interface ProgressRingProps {
  /** 0..1 (clamped). */
  value: number
  size?: number
  stroke?: number
  /** Accessible description, e.g. "12 з 30 відповідей". */
  label: string
  /** Content in the middle of the ring. */
  children?: ReactNode
}

export function ProgressRing({ value, size = 120, stroke = 10, label, children }: ProgressRingProps) {
  const gradientId = useId()
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r
  const share = Math.min(1, Math.max(0, value))
  return (
    <div className="ui-ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--pink)" />
          </linearGradient>
        </defs>
        <circle className="ui-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="ui-ring-value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          stroke={`url(#${gradientId})`}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <div className="ui-ring-center">{children}</div>}
    </div>
  )
}
