import { Icon } from '../../../components/Icon'
import { Markdown } from '../../../components/Markdown'
import type { Question, QuestionExtras } from '../../../types'
import type { SessionItem } from '../engine'
import '../quiz.css'

/** Extras of the question behind a session item (terms have none). */
export function extrasOf(item: SessionItem): QuestionExtras | undefined {
  return item.type === 'term' ? undefined : item.question
}

/** Small tag above the question, e.g. «Від помічника». */
export function QuestionBadge({ badge }: { badge?: string }) {
  if (!badge) return null
  return <span className="chip qz-badge">{badge}</span>
}

/** External pages needed to solve the task (block explorer, …), as buttons. */
export function QuestionLinks({ links }: { links?: QuestionExtras['links'] }) {
  if (!links?.length) return null
  return (
    <div className="qz-links">
      {links.map((l) => (
        <a key={l.href + l.label} className="btn btn-soft btn-sm qz-link" href={l.href} target="_blank" rel="noopener noreferrer">
          <span>{l.label}</span>
          <Icon name="external" size={16} />
        </a>
      ))}
    </div>
  )
}

const CONFIDENCE_NOTE: Record<NonNullable<QuestionExtras['confidence']>, string> = {
  high: 'Ключ складено помічником',
  medium: 'Ключ складено помічником · впевненість середня',
  low: '⚠️ Ключ складено помічником · впевненість низька — уточни у викладача',
}

/** «Чому так» after the answer is shown; for draft keys, a note on how sure the answer is. */
export function Explanation({ question }: { question?: Pick<Question, 'explanation' | 'confidence'> }) {
  if (!question || (!question.explanation && !question.confidence)) return null
  const { explanation, confidence } = question
  return (
    <aside className={`qz-why${confidence === 'low' ? ' is-low' : ''}`} aria-label="Пояснення">
      {confidence && <p className="qz-why-note">{CONFIDENCE_NOTE[confidence]}</p>}
      {explanation && (
        <>
          <span className="qz-why-title">Чому так</span>
          <Markdown source={explanation} compact />
        </>
      )}
    </aside>
  )
}
