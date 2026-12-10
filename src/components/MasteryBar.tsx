import type { Mastery } from '../lib/stats'

interface MasteryBarProps {
  mastery: Mastery
  /** Show the colored legend with counts under the bar. */
  legend?: boolean
}

const PARTS = [
  { key: 'mastered', label: 'вивчено' },
  { key: 'learning', label: 'вчу' },
  { key: 'new', label: 'нове' },
] as const

export function MasteryBar({ mastery, legend }: MasteryBarProps) {
  const { total } = mastery
  const summary = PARTS.map((p) => `${p.label}: ${mastery[p.key]}`).join(', ')
  return (
    <div className="ui-mastery">
      <div className="ui-mastery-bar" role="img" aria-label={`З ${total}: ${summary}`}>
        {total > 0 &&
          PARTS.map((p) =>
            mastery[p.key] > 0 ? (
              <span key={p.key} className={`ui-mastery-${p.key}`} style={{ flexGrow: mastery[p.key] }} />
            ) : null,
          )}
      </div>
      {legend && (
        <div className="ui-mastery-legend" aria-hidden="true">
          {PARTS.map((p) => (
            <span key={p.key}>
              <i className={`ui-mastery-${p.key}`} />
              {p.label} <b>{mastery[p.key]}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
