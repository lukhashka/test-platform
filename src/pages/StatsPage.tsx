import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { Heatmap } from '../components/Heatmap'
import { Icon } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { ScoreText } from '../components/ScoreText'
import { StatTile } from '../components/StatTile'
import { BarChart } from '../components/charts/BarChart'
import { LineChart } from '../components/charts/LineChart'
import { MODE_LABELS, count, dateTime, duration, percent, shortDate } from '../components/format'
import { useNow } from '../components/hooks'
import { content } from '../content'
import {
  accuracySeries,
  answersByDay,
  examHistory,
  glossaryItemIds,
  hardestItems,
  hasAnyProgress,
  mastery,
  masteryShare,
  recentAttempts,
  setItemIds,
  streak,
  totals,
  type HardItem,
  type Mastery,
} from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Attempt, CardState } from '../types'
import { questionById, questionIds, questionText, sourceTitle } from './lookup'
import { routes } from '../lib/routes'

const answersLabel = (n: number) => count(n, 'відповідь', 'відповіді', 'відповідей')

export function StatsPage() {
  const progress = useProgress()
  const now = useNow()

  if (!hasAnyProgress(progress)) {
    return (
      <div className="pg">
        <header className="pg-head">
          <h1>Статистика</h1>
        </header>
        <div className="card">
          <EmptyState
            emoji="📈"
            title="Тут з’явиться твій прогрес"
            action={
              <Link to={routes.library()} className="btn btn-primary">
                Почати тренування
              </Link>
            }
          >
            Пройди кілька питань — і побачиш серію днів, точність, графіки та найскладніші питання.
          </EmptyState>
        </div>
      </div>
    )
  }

  const { attempts, cards, settings } = progress
  return (
    <div className="pg">
      <header className="pg-head">
        <h1>Статистика</h1>
        <p>Усе, чого ти вже досягла 💜</p>
      </header>
      <Kpis attempts={attempts} cards={cards} now={now} />

      <section className="card">
        <div className="pg-card-title">
          <h2>Активність</h2>
          <span className="muted small">16 тижнів</span>
        </div>
        <ActivityHeatmap attempts={attempts} goal={settings.dailyGoal} now={now} />
      </section>

      <div className="pg-two">
        <AccuracyCard attempts={attempts} now={now} />
        <ExamsCard attempts={attempts} />
      </div>

      <MasteryCard cards={cards} />
      <HardestCard items={hardestItems(cards, { only: questionIds })} />
      <HistoryCard attempts={recentAttempts(attempts, 10)} />
    </div>
  )
}

function Kpis({ attempts, cards, now }: { attempts: Attempt[]; cards: Record<string, CardState>; now: number }) {
  const t = totals({ attempts })
  const days = streak(attempts, now)
  const all = [...content.sets.flatMap(setItemIds), ...content.glossaries.flatMap((g) => glossaryItemIds(g))]
  const m = mastery(cards, all)
  return (
    <section className="pg-tiles pg-tiles-5" aria-label="Підсумки">
      <StatTile icon="check" label="відповідей" value={t.answers} tone="accent" />
      <StatTile
        icon="target"
        label="точність"
        value={t.accuracy === null ? '—' : percent(t.accuracy)}
        hint={`${t.correct} правильно`}
        tone="mint"
      />
      <StatTile icon="flame" label="серія днів" value={days} hint={days ? 'так тримати!' : 'почни сьогодні'} tone="peach" />
      <StatTile icon="trophy" label="вивчено" value={percent(masteryShare(m))} hint={`${m.mastered} з ${m.total}`} tone="pink" />
      <StatTile icon="clock" label="час навчання" value={duration(t.timeSec)} tone="accent" />
    </section>
  )
}

function ActivityHeatmap({ attempts, goal, now }: { attempts: Attempt[]; goal: number; now: number }) {
  const values = useMemo(
    () => new Map([...answersByDay(attempts)].map(([day, s]) => [day, s.total])),
    [attempts],
  )
  return <Heatmap values={values} goal={goal} now={now} />
}

function AccuracyCard({ attempts, now }: { attempts: Attempt[]; now: number }) {
  const series = accuracySeries(attempts, 30, now)
  const points = series.map((d) => ({
    label: shortDate(d.date),
    value: d.accuracy,
    detail: d.total ? answersLabel(d.total) : 'без відповідей',
  }))
  const hasData = series.some((d) => d.accuracy !== null)
  return (
    <section className="card">
      <div className="pg-card-title">
        <h2>Точність</h2>
        <span className="muted small">30 днів</span>
      </div>
      {hasData ? (
        <LineChart points={points} ariaLabel="Точність відповідей за останні 30 днів" />
      ) : (
        <EmptyState compact emoji="🎯" title="За останній місяць відповідей немає" />
      )}
    </section>
  )
}

function ExamsCard({ attempts }: { attempts: Attempt[] }) {
  const exams = examHistory(attempts)
  const lastExams = exams.slice(-12)
  return (
    <section className="card">
      <div className="pg-card-title">
        <h2>Іспити</h2>
        {exams.length > 0 && <span className="muted small">{count(exams.length, 'спроба', 'спроби', 'спроб')}</span>}
      </div>
      {exams.length === 0 ? (
        <EmptyState
          compact
          emoji="⏱️"
          title="Іспитів ще не було"
          action={
            <Link to={routes.library()} className="btn btn-soft">
              Обрати тест
            </Link>
          }
        >
          Спробуй режим «Іспит», коли почуваєшся впевнено.
        </EmptyState>
      ) : (
        <div className="stack">
          <BarChart
            ariaLabel="Результати іспитів"
            bars={lastExams.map((a) => ({
              label: shortDate(a.finishedAt),
              value: a.score,
              detail: `${a.correct} з ${a.total} · ${sourceTitle(a.setId)}`,
            }))}
          />
          <ul className="pg-list">
            {[...lastExams]
              .reverse()
              .slice(0, 4)
              .map((a) => (
                <AttemptRow key={a.id} attempt={a} />
              ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function MasteryCard({ cards }: { cards: Record<string, CardState> }) {
  const rows: { id: string; title: string; to: string; m: Mastery }[] = [
    ...content.sets.map((s) => ({ id: s.id, title: s.title, to: routes.set(s.id), m: mastery(cards, setItemIds(s)) })),
    ...content.glossaries.map((g) => ({
      id: g.id,
      title: g.title,
      to: routes.glossary(g.id),
      m: mastery(cards, glossaryItemIds(g)),
    })),
  ]
  return (
    <section className="card">
      <div className="pg-card-title">
        <h2>Вивчення за темами</h2>
      </div>
      {rows.map((r) => (
        <div key={r.id} className="pg-mastery-row">
          <header>
            <Link to={r.to}>{r.title}</Link>
            <span>{percent(masteryShare(r.m))}</span>
          </header>
          <MasteryBar mastery={r.m} legend />
        </div>
      ))}
    </section>
  )
}

function HardestCard({ items }: { items: HardItem[] }) {
  const bySet = new Map<string, string[]>()
  for (const h of items) bySet.set(h.setId, [...(bySet.get(h.setId) ?? []), h.itemId])

  return (
    <section className="card">
      <div className="pg-card-title">
        <h2>Найскладніші питання</h2>
      </div>
      {items.length === 0 ? (
        <EmptyState compact emoji="🌿" title="Складних питань поки немає">
          Тут з’являться питання, у яких траплялися помилки.
        </EmptyState>
      ) : (
        <div className="stack">
          <ul className="pg-list">
            {items.map((h) => {
              const found = questionById.get(h.itemId)
              if (!found) return null
              return (
                <li key={h.itemId}>
                  <Link to={routes.practice(h.setId, { ids: [h.itemId] })} className="pg-link">
                    <span className="pg-link-main">
                      <span className="pg-clamp">{questionText(found.question)}</span>
                      <span className="pg-link-meta">
                        <span className="chip chip-bad">помилок {h.wrong}</span>
                        <span>
                          {found.set.title} · №{found.question.number}
                        </span>
                      </span>
                    </span>
                    <span className="pg-score pg-score-low">{percent(h.accuracy)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <div className="row">
            {[...bySet].map(([setId, ids]) => (
              <Link key={setId} to={routes.practice(setId, { ids })} className="btn btn-soft">
                <Icon name="play" />
                {bySet.size > 1 ? `${sourceTitle(setId)}: потренувати ${ids.length}` : 'Потренувати ці питання'}
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function HistoryCard({ attempts }: { attempts: Attempt[] }) {
  return (
    <section className="card">
      <div className="pg-card-title">
        <h2>Останні спроби</h2>
      </div>
      {attempts.length === 0 ? (
        <EmptyState compact emoji="🗂️" title="Ще немає завершених спроб" />
      ) : (
        <ul className="pg-list">
          {attempts.map((a) => (
            <AttemptRow key={a.id} attempt={a} />
          ))}
        </ul>
      )}
    </section>
  )
}

function AttemptRow({ attempt: a }: { attempt: Attempt }) {
  return (
    <li>
      <Link to={routes.attempt(a.id)} className="pg-link">
        <span className="pg-link-main">
          <span className="pg-link-title">
            {MODE_LABELS[a.mode]} · {sourceTitle(a.setId)}
          </span>
          <span className="pg-link-meta">
            <span>{dateTime(a.finishedAt)}</span>
            <span>
              {a.correct} з {a.total}
            </span>
            <span>{duration(a.durationSec)}</span>
          </span>
        </span>
        <ScoreText score={a.score} />
        <Icon name="chevronRight" size={18} />
      </Link>
    </li>
  )
}
