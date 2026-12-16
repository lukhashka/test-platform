import { useDeferredValue, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { Markdown } from '../components/Markdown'
import { Icon, type IconName } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { StatusChip } from '../components/StatusChip'
import { SubjectChip } from '../components/SubjectChip'
import { count, percent } from '../components/format'
import { useDueCount } from '../components/hooks'
import { getSubject } from '../content'
import { cardStatus, type CardStatus } from '../lib/srs'
import { itemAccuracy, mastery, masteryShare, newItemIds, setItemIds, wrongItemIds } from '../lib/stats'
import { routes, useRouteSet } from '../lib/routes'
import { useProgress } from '../lib/store'
import type { CardState, TestSet } from '../types'
import { UnverifiedChip } from '../components/UnverifiedChip'
import { questionSearchText, questionText } from './lookup'
import { MissingContent } from './NotFoundPage'

export function SetPage() {
  const set = useRouteSet()
  if (!set) {
    return <MissingContent title="Такого тесту не знайдено" text="Можливо, його перейменували. Оберіть тест зі списку." />
  }
  return <SetView set={set} />
}

export function SetView({ set }: { set: TestSet }) {
  const { cards, settings } = useProgress()
  const ids = useMemo(() => setItemIds(set), [set])
  const idSet = useMemo(() => new Set(ids), [ids])
  const due = useDueCount(idSet)
  const m = mastery(cards, ids)
  const wrong = wrongItemIds(cards, ids).length
  const fresh = newItemIds(cards, ids).length
  const subject = getSubject(set.subjectId)
  const examCount = settings.examQuestionCount > 0 ? Math.min(settings.examQuestionCount, ids.length) : ids.length

  return (
    <div className="pg">
      <header className="pg-head">
        {subject && <SubjectChip subject={subject} />}
        <h1>
          {set.title}
          {set.unverified && <UnverifiedChip />}
        </h1>
        <p>
          {count(ids.length, 'питання', 'питання', 'питань')} · вивчено {percent(masteryShare(m))}
        </p>
      </header>
      {set.unverified && (
        <div className="pg-callout pg-callout-warn" role="note">
          <span aria-hidden="true">⚠️</span>
          <p>
            Відповіді в цьому наборі не з ключа викладача — їх склав помічник. Біля кожного питання є пояснення; де
            впевненість низька, це позначено.
          </p>
        </div>
      )}
      {set.intro && (
        <div className="card pg-set-intro">
          <Markdown source={set.intro} compact />
        </div>
      )}
      <div className="card">
        <MasteryBar mastery={m} legend />
      </div>

      <section className="pg-mode-grid" aria-label="Режими">
        <ModeButton to={routes.practice(set.id)} icon="play" title="Тренування" sub="Усі питання" primary />
        <ModeButton
          to={routes.practice(set.id, { only: 'wrong' })}
          icon="target"
          title="Тільки помилки"
          sub={wrong ? count(wrong, 'питання', 'питання', 'питань') : 'Помилок немає'}
          disabled={!wrong}
        />
        <ModeButton
          to={routes.practice(set.id, { only: 'new' })}
          icon="sparkles"
          title="Нові"
          sub={fresh ? count(fresh, 'питання', 'питання', 'питань') : 'Нових немає'}
          disabled={!fresh}
        />
        <ModeButton
          to={routes.exam(set.id)}
          icon="timer"
          title="Іспит"
          sub={`${settings.examMinutes} хв · ${count(examCount, 'питання', 'питання', 'питань')}`}
        />
        <ModeButton
          to={routes.review(set.id)}
          icon="repeat"
          title="Повторення"
          sub={due ? `${count(due, 'картка', 'картки', 'карток')} чекають` : 'Поки нічого'}
          disabled={!due}
        />
      </section>

      <QuestionList set={set} cards={cards} />
    </div>
  )
}

interface ModeButtonProps {
  to: string
  icon: IconName
  title: string
  sub: string
  primary?: boolean
  disabled?: boolean
}

function ModeButton({ to, icon, title, sub, primary, disabled }: ModeButtonProps) {
  const className = primary ? 'pg-mode-btn is-primary' : 'pg-mode-btn'
  const body = (
    <>
      <Icon name={icon} size={22} />
      <b>{title}</b>
      <span>{sub}</span>
    </>
  )
  if (disabled) {
    return (
      <div className={className} aria-disabled="true">
        {body}
      </div>
    )
  }
  return (
    <Link to={to} className={className}>
      {body}
    </Link>
  )
}

type Filter = 'all' | CardStatus
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Усі' },
  { value: 'new', label: 'Нові' },
  { value: 'learning', label: 'Вчу' },
  { value: 'mastered', label: 'Вивчено' },
]

function QuestionList({ set, cards }: { set: TestSet; cards: Record<string, CardState> }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())

  const rows = useMemo(
    () =>
      set.questions.map((q) => ({
        q,
        text: questionText(q),
        haystack: questionSearchText(q),
        status: cardStatus(cards[q.id]),
        accuracy: itemAccuracy(cards[q.id]),
      })),
    [set, cards],
  )
  const counts = { all: rows.length, new: 0, learning: 0, mastered: 0 }
  for (const r of rows) counts[r.status] += 1
  const visible = rows.filter(
    (r) => (filter === 'all' || r.status === filter) && (!deferredQuery || r.haystack.includes(deferredQuery)),
  )

  return (
    <section className="pg-section">
      <div className="pg-section-head">
        <h2>Питання</h2>
        <span className="muted small">торкнись, щоб потренувати одне</span>
      </div>
      <label className="pg-search">
        <Icon name="search" size={18} />
        <input
          className="input"
          type="search"
          placeholder="Пошук у питаннях і відповідях"
          aria-label="Пошук питань"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="pg-filters" role="group" aria-label="Фільтр за статусом">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            className="pg-filter"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
          >
            {f.label} · {counts[f.value]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState compact emoji="🔍" title="Нічого не знайдено">
          Спробуй інше слово або інший фільтр.
        </EmptyState>
      ) : (
        <ul className="pg-list">
          {visible.map(({ q, text, status, accuracy }) => (
            <li key={q.id}>
              <Link to={routes.practice(set.id, { ids: [q.id] })} className="pg-link">
                <span className="pg-q-num">{q.number}</span>
                <span className="pg-link-main">
                  <span className="pg-clamp">{text}</span>
                  <span className="pg-link-meta">
                    <StatusChip status={status} />
                    {q.kind === 'match' && <span>{q.ordered ? 'послідовність' : 'відповідність'}</span>}
                    {q.kind === 'gap' && <span>впиши відповідь</span>}
                    {accuracy !== null && <span>точність {percent(accuracy)}</span>}
                  </span>
                </span>
                <Icon name="chevronRight" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
