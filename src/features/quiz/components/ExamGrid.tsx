import '../quiz.css'

interface Props {
  current: number
  answered: boolean[]
  flagged: ReadonlySet<number>
  onGo: (index: number) => void
  onSubmit: () => void
}

/** Number grid for free navigation: answered / flagged / current. */
export function ExamGrid({ current, answered, flagged, onGo, onSubmit }: Props) {
  const done = answered.filter(Boolean).length
  return (
    <section className="card qz-grid-card" aria-label="Навігація по питаннях">
      <div className="qz-grid-head">
        <h2 className="qz-grid-title">Усі питання</h2>
        <span className="muted small">
          {done} з {answered.length} з відповіддю
        </span>
      </div>
      <div className="qz-grid">
        {answered.map((isAnswered, i) => {
          const isFlagged = flagged.has(i)
          const status = [isAnswered ? 'є відповідь' : 'без відповіді', isFlagged ? 'позначено' : ''].filter(Boolean)
          return (
            <button
              key={i}
              type="button"
              className={`qz-grid-cell${isAnswered ? ' is-answered' : ''}${isFlagged ? ' is-flagged' : ''}${
                i === current ? ' is-current' : ''
              }`}
              aria-current={i === current ? 'step' : undefined}
              aria-label={`Питання ${i + 1}: ${status.join(', ')}`}
              onClick={() => onGo(i)}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <div className="qz-legend muted small" aria-hidden="true">
        <span>
          <i className="qz-legend-dot is-answered" /> з відповіддю
        </span>
        <span>
          <i className="qz-legend-dot is-flagged" /> позначено
        </span>
      </div>
      <button type="button" className="btn btn-soft btn-block" onClick={onSubmit}>
        Здати тест
      </button>
    </section>
  )
}
