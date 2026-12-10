import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { content } from '../../content'
import { store, useProgress, useSettings } from '../../lib/store'
import { buildReviewQueue, nextDueAt } from './engine'
import { fromNow } from './format'
import { homeOf, sessionItemFor } from './lookup'
import { useReviewScopeId } from './query'
import { attemptConfigOf, sessionConfigFrom } from './session'
import { EmptyState } from './components/EmptyState'
import { InstantRun } from './components/InstantRun'
import './quiz.css'
import { routes } from '../../lib/routes'

export function ReviewPage() {
  const location = useLocation()
  return <ReviewSession key={location.key} />
}

function ReviewSession() {
  const settings = useSettings()
  const setId = useReviewScopeId()
  // review keeps its own queue: no count / source / range / total time from the defaults
  const [config] = useState(() => ({ ...sessionConfigFrom(settings, 'practice'), minutes: 0, count: 0 }))
  const home = homeOf(setId)
  // snapshot: answering during the session must not reshuffle the queue
  const [items] = useState(() =>
    buildReviewQueue(content, store.getState().cards, { setId: setId ?? undefined }).flatMap(
      (ref) => sessionItemFor(ref.itemId, config.shuffleChoices) ?? [],
    ),
  )

  if (items.length === 0) return <ReviewDone setId={setId} />

  return (
    <InstantRun
      items={items}
      mode="review"
      setId={setId}
      title="Повторення"
      badge={setId && <span className="chip">{home.title}</span>}
      exitTo={home.to}
      config={config}
      attemptConfig={attemptConfigOf(config, 'practice')}
    />
  )
}

function ReviewDone({ setId }: { setId: string | null }) {
  const { cards } = useProgress()
  const next = nextDueAt(content, cards, setId ?? undefined)
  const home = homeOf(setId)
  if (next === null) {
    return (
      <EmptyState
        emoji="🌱"
        title="Ще нічого повторювати"
        actions={
          <Link className="btn btn-primary" to={routes.library()}>
            Обрати тест
          </Link>
        }
      >
        Пройди тест або картки — і тут з'являться питання, які варто освіжити в пам'яті.
      </EmptyState>
    )
  }
  return (
    <EmptyState
      emoji="🎉"
      title="Усе повторено"
      actions={
        <Link className="btn btn-soft" to={home.to}>
          {home.label}
        </Link>
      }
    >
      Наступне повторення — {fromNow(next)}.
    </EmptyState>
  )
}
