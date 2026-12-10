import { percent } from './format'

/** Colored percentage: green ≥ 80%, amber ≥ 50%, pink-red below. */
export function ScoreText({ score }: { score: number }) {
  const tone = score >= 0.8 ? 'good' : score >= 0.5 ? 'mid' : 'low'
  return <span className={`pg-score pg-score-${tone}`}>{percent(score)}</span>
}
