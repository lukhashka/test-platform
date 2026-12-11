import type { Grade, SessionItem } from '../engine'
import { plural } from '../format'
import '../quiz.css'

/** One-line verdict: "Правильно!" or "Правильно 2 з 3 · зайвих 1". */
function feedbackText(g: Grade, kind: SessionItem['type']): string {
  if (g.correct) return g.typo ? `Зараховано, але правильно пишеться: ${g.expected}` : 'Правильно!'
  if (kind === 'term' || kind === 'gap') return 'Неправильно'
  const tail = kind === 'match' ? (g.of === 1 ? ' пари' : ' пар') : '' // "з 1 пари", "з 4 пар"
  const extra = g.extra > 0 ? ` · ${g.extra} ${plural(g.extra, ['зайва', 'зайві', 'зайвих'])}` : ''
  return `Правильно ${g.hits} з ${g.of}${tail}${extra}`
}

interface Props {
  grade: Grade
  kind: SessionItem['type']
  /** Appended after the verdict, e.g. "з 2-ї спроби". */
  note?: string
}

export function Feedback({ grade, kind, note }: Props) {
  const tone = grade.correct ? 'ok' : grade.score > 0 ? 'part' : 'bad'
  return (
    <p className={`qz-feedback is-${tone}`} role="status">
      <span className="qz-feedback-icon" aria-hidden="true">
        {grade.correct ? '✓' : grade.score > 0 ? '◐' : '✕'}
      </span>
      {feedbackText(grade, kind)}
      {note && <span className="qz-feedback-note"> · {note}</span>}
    </p>
  )
}
