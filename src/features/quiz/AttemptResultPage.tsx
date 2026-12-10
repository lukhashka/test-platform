import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Attempt } from '../../types'
import { getSet } from '../../content'
import { useProgress } from '../../lib/store'
import { toPoints } from './engine'
import { MODE_LABELS, duration } from './format'
import { homeOf } from './lookup'
import { AttemptItem } from './components/AttemptItem'
import { MissingContent } from './components/EmptyState'
import { ScoreRing } from './components/ScoreRing'
import { Segmented } from './components/Segmented'
import './quiz.css'
import { routes } from '../../lib/routes'

export function AttemptResultPage() {
  const { attemptId = '' } = useParams()
  const attempt = useProgress().attempts.find((a) => a.id === attemptId)
  if (!attempt) return <MissingContent title="Спробу не знайдено" />
  return <AttemptResult attempt={attempt} />
}

function cheer(score: number): string {
  if (score >= 0.9) return 'Чудово! 🌸'
  if (score >= 0.7) return 'Гарний результат ✨'
  if (score >= 0.5) return 'Непогано — ще трохи практики'
  return 'Варто повторити — усе вийде 💪'
}

function againPath(a: Attempt): string {
  if (!a.setId || a.mode === 'review') return routes.review(a.setId ?? undefined)
  switch (a.mode) {
    case 'practice':
      return routes.practice(a.setId)
    case 'exam':
      return routes.exam(a.setId)
    case 'flashcards':
      return routes.flashcards(a.setId)
    case 'terms-quiz':
      return routes.termsQuiz(a.setId)
  }
}

/** "Пройти помилки ще раз" works for test sets: wrong questions that still exist. */
function retryWrongPath(a: Attempt): string | null {
  const set = a.setId ? getSet(a.setId) : undefined
  if (!set) return null
  const inSet = new Set(set.questions.map((q) => q.id))
  const wrong = a.answers.filter((x) => !x.correct && inSet.has(x.itemId)).map((x) => x.itemId)
  return wrong.length ? routes.practice(set.id, { ids: wrong }) : null
}

type Filter = 'all' | 'wrong'

function AttemptResult({ attempt }: { attempt: Attempt }) {
  const home = homeOf(attempt.setId)
  const retry = retryWrongPath(attempt)
  const wrongCount = attempt.answers.filter((a) => !a.correct).length
  const [filter, setFilter] = useState<Filter>(wrongCount > 0 ? 'wrong' : 'all')
  const shown = attempt.answers
    .map((log, i) => ({ log, position: i + 1 }))
    .filter(({ log }) => filter === 'all' || !log.correct)
  const isExam = attempt.mode === 'exam'

  return (
    <div className="qz-page">
      <section className="card qz-result">
        <div className="qz-result-top">
          <span className="chip">{MODE_LABELS[attempt.mode]}</span>
          <span className="muted small">
            {new Date(attempt.finishedAt).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
        </div>
        <h1 className="qz-title">{home.title}</h1>
        <ScoreRing score={attempt.score} caption={isExam ? `${toPoints(attempt.score)} / 100` : undefined} />
        <p className="qz-cheer">{cheer(attempt.score)}</p>
        <dl className="qz-stats">
          <div>
            <dt>Правильно</dt>
            <dd>
              {attempt.correct} з {attempt.total}
            </dd>
          </div>
          <div>
            <dt>Час</dt>
            <dd>{duration(attempt.durationSec)}</dd>
          </div>
          {isExam && (
            <div>
              <dt>Бали</dt>
              <dd>{toPoints(attempt.score)} / 100</dd>
            </div>
          )}
        </dl>
        <div className="qz-result-actions">
          {retry && (
            <Link className="btn btn-primary btn-block" to={retry}>
              Пройти помилки ще раз
            </Link>
          )}
          <div className="qz-actions-pair">
            <Link className={`btn ${retry ? 'btn-soft' : 'btn-primary'}`} to={againPath(attempt)}>
              Ще раз
            </Link>
            <Link className="btn" to={home.to}>
              {home.label}
            </Link>
          </div>
        </div>
      </section>

      <section className="qz-breakdown">
        <div className="qz-breakdown-head">
          <h2>Розбір</h2>
          <Segmented<Filter>
            label="Показати"
            options={[
              { value: 'wrong', label: `Помилки (${wrongCount})` },
              { value: 'all', label: `Усі (${attempt.answers.length})` },
            ]}
            value={filter}
            onChange={setFilter}
          />
        </div>
        {shown.length === 0 ? (
          <p className="muted qz-center">Помилок немає — усе правильно 🎉</p>
        ) : (
          <ol className="qz-break-list">
            {shown.map(({ log, position }) => (
              <AttemptItem key={`${log.itemId}-${position}`} log={log} position={position} />
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
