import { useId } from 'react'
import '../quiz.css'

interface Props {
  score: number // 0..1
  size?: number
  caption?: string
}

/** Circular score indicator with a lavender→pink gradient stroke. */
export function ScoreRing({ score, size = 148, caption }: Props) {
  const gradientId = useId()
  const stroke = 12
  const r = (size - stroke) / 2
  const circumference = 2 * Math.PI * r
  const value = Math.min(1, Math.max(0, score))
  return (
    <div className="qz-ring" style={{ width: size, height: size }} role="img" aria-label={`Результат ${Math.round(value * 100)}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--pink)" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-soft)" strokeWidth={stroke} />
        <circle
          className="qz-ring-value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - value)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="qz-ring-label" aria-hidden="true">
        <strong>{Math.round(value * 100)}%</strong>
        {caption && <span>{caption}</span>}
      </div>
    </div>
  )
}
