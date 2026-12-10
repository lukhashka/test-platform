import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Attempt } from '../../types'
import { useProgress } from '../../lib/store'
import { routes } from '../../lib/routes'
import { passed, toPoints } from './engine'
import { MODE_LABELS, duration } from './format'
import { findItem, homeOf } from './lookup'
import { useAttemptIdParam } from './query'
import { describeConfig } from './session'
import { AttemptItem } from './components/AttemptItem'
import { MissingContent } from './components/EmptyState'
import { ScoreRing } from './components/ScoreRing'
import { Segmented } from './components/Segmented'
import './quiz.css'

export function AttemptResultPage() {
  const attemptId = useAttemptIdParam()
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

const isCustom = (a: Attempt) => !!a.config?.custom

function againPath(a: Attempt): string {
  if (isCustom(a)) return routes.customTest()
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

/**
 * "Пройти помилки ще раз": wrong questions that still exist, practised in
 * their set. A mixed attempt ("Свій тест", review) works when all of them
 * come from one set.
 */
function retryWrongPath(a: Attempt): string | null {
  const bySet = new Map<string, string[]>()
  for (const x of a.answers) {
    if (x.correct || x.repeat) continue
    const found = findItem(x.itemId)
    if (found?.kind !== 'question' || (a.setId && found.set.id !== a.setId)) continue
    const ids = bySet.get(found.set.id) ?? []
    if (!ids.includes(x.itemId)) ids.push(x.itemId)
    bySet.set(found.set.id, ids)
  }
  if (bySet.size !== 1) return null
  const [[setId, ids]] = [...bySet]
  return routes.practice(setId, { ids })
}

function homeFor(a: Attempt) {
  if (isCustom(a) && !a.setId) return { to: routes.customTest(), label: 'Свій тест', title: 'Свій тест' }
  return homeOf(a.setId)
}

type Filter = 'all' | 'wrong'

function AttemptResult({ attempt }: { attempt: Attempt }) {
  const home = homeFor(attempt)
  const retry = retryWrongPath(attempt)
  const wrongCount = attempt.answers.filter((a) => !a.correct).length
  const [filter, setFilter] = useState<Filter>(wrongCount > 0 ? 'wrong' : 'all')
  const shown = attempt.answers
    .map((log, i) => ({ log, position: i + 1 }))
    .filter(({ log }) => filter === 'all' || !log.correct)
  const isExam = attempt.mode === 'exam'
  const verdict = passed(attempt)
  const modeLine = describeConfig(attempt.config, attempt.mode)

  return (
    <div className="qz-page">
      <section className="card qz-result">
        <div className="qz-result-top">
          <span className="chip">{isCustom(attempt) ? `Свій тест · ${MODE_LABELS[attempt.mode]}` : MODE_LABELS[attempt.mode]}</span>
          <span className="muted small">
            {new Date(attempt.finishedAt).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
        </div>
        <h1 className="qz-title">{home.title}</h1>
        {modeLine.length > 0 && <p className="qz-mode-line">Режим: {modeLine.join(', ')}</p>}
        <ScoreRing score={attempt.score} caption={isExam ? `${toPoints(attempt.score)} / 100` : undefined} />
        {verdict !== null ? (
          <p className="qz-cheer">
            <span className={`chip ${verdict ? 'chip-ok' : 'chip-bad'}`}>{verdict ? '✓ Склала' : '✕ Не склала'}</span>{' '}
            {verdict ? cheer(attempt.score) : `Потрібно ${attempt.config?.passPercent} зі 100 — ще трохи 💪`}
          </p>
        ) : (
          <p className="qz-cheer">{cheer(attempt.score)}</p>
        )}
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
            <Link className="btn" to={home.to === againPath(attempt) ? routes.library() : home.to}>
              {home.to === againPath(attempt) ? 'До бібліотеки' : home.label}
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
