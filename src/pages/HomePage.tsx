import { Link } from 'react-router-dom'
import { InstallCard } from '../app/InstallCard'
import { Icon, type IconName } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { ProgressRing } from '../components/ProgressRing'
import { count, percent, timeOfDayGreeting } from '../components/format'
import { useDisplayName, useDueCount, useNow } from '../components/hooks'
import { content, getGlossary, getSet } from '../content'
import {
  answersToday,
  glossaryItemIds,
  hasAnyProgress,
  lastStudied,
  mastery,
  masteryShare,
  setItemIds,
  streak,
  subjectItemIds,
} from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Attempt, Subject } from '../types'
import { routes } from '../lib/routes'

const CHEERS = [
  'Маленькі кроки щодня — і все вийде 💜',
  'Помилки — теж навчання. Кожна робить тебе сильнішою ✨',
  'Кілька хвилин зараз — спокійніше на іспиті 🌷',
  'Головне — регулярність, а не швидкість 🐢',
  'Ти вже знаєш більше, ніж учора 🌸',
  'Віримо в тебе! Наступне питання — твоє 💫',
  'Трішки практики — і терміни самі запам’ятаються 📚',
]

const MODES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'play', title: 'Тренування', text: 'Відповідай і одразу бач, де правильно.' },
  { icon: 'timer', title: 'Іспит', text: 'Як на справжньому тесті: на час, результат у кінці.' },
  { icon: 'repeat', title: 'Повторення', text: 'Питання повертаються саме тоді, коли їх час освіжити.' },
  { icon: 'cards', title: 'Картки', text: 'Гортай терміни й перевіряй себе.' },
]

/** Where "Продовжити" leads: the last set (or glossary) studied, else the first set. */
function continueLink(last: Attempt | undefined): { to: string; title: string } | null {
  const id = last?.setId ?? content.sets[0]?.id
  if (!id) return null
  const set = getSet(id)
  if (set) return { to: routes.practice(id), title: set.title }
  const glossary = getGlossary(id)
  return glossary ? { to: routes.flashcards(id), title: glossary.title } : null
}

function dayOfYear(ts: number) {
  return Math.floor((ts - new Date(new Date(ts).getFullYear(), 0, 1).getTime()) / 86_400_000)
}

export function HomePage() {
  const progress = useProgress()
  const now = useNow()
  const name = useDisplayName()
  const due = useDueCount()
  const fresh = !hasAnyProgress(progress)

  return (
    <div className="pg">
      <header className="pg-head pg-hero">
        <span className="pg-eyebrow">{timeOfDayGreeting(new Date(now).getHours())}</span>
        <h1>{name ? `Привіт, ${name}!` : 'Привіт!'}</h1>
        {!fresh && <p className="pg-cheer">{CHEERS[dayOfYear(now) % CHEERS.length]}</p>}
      </header>

      {fresh ? (
        <Welcome />
      ) : (
        <Today attempts={progress.attempts} goal={progress.settings.dailyGoal} due={due} now={now} />
      )}

      <InstallCard />

      <section className="pg-section" aria-labelledby="home-subjects">
        <div className="pg-section-head">
          <h2 id="home-subjects">Предмети</h2>
          <Link to={routes.library()} className="muted small">
            Усі матеріали
          </Link>
        </div>
        {content.subjects.map((s) => (
          <SubjectCard key={s.id} subject={s} />
        ))}
      </section>
    </div>
  )
}

function Today({ attempts, goal, due, now }: { attempts: Attempt[]; goal: number; due: number; now: number }) {
  const today = answersToday(attempts, now)
  const days = streak(attempts, now)
  const left = Math.max(0, goal - today)
  const next = continueLink(lastStudied(attempts))

  return (
    <section className="card pg-today" aria-label="Сьогодні">
      <div className="pg-today-top">
        <ProgressRing value={today / Math.max(1, goal)} size={104} label={`Сьогодні ${today} з ${goal} відповідей`}>
          <span className="pg-ring-num">{today}</span>
          <span className="pg-ring-sub">з {goal}</span>
        </ProgressRing>
        <div className="pg-today-info">
          <h2>Ціль на сьогодні</h2>
          <span className="muted small">
            {left > 0 ? `Ще ${count(left, 'відповідь', 'відповіді', 'відповідей')} — і готово` : 'Виконано! Ти молодець 🎉'}
          </span>
          <span className="chip chip-warn pg-streak">
            🔥 {days > 0 ? `${count(days, 'день', 'дні', 'днів')} поспіль` : 'Почни серію сьогодні'}
          </span>
        </div>
      </div>
      {due > 0 ? (
        <Link to={routes.review()} className="btn btn-primary pg-cta">
          <Icon name="repeat" />
          Повторити {count(due, 'картку', 'картки', 'карток')}
        </Link>
      ) : (
        next && (
          <Link to={next.to} className="btn btn-primary pg-cta" aria-label={`Продовжити: ${next.title}`}>
            <Icon name="play" />
            Продовжити
          </Link>
        )
      )}
    </section>
  )
}

function Welcome() {
  const start = continueLink(undefined)
  return (
    <section className="card pg-welcome">
      <div>
        <h2>Ласкаво просимо! 🌷</h2>
        <p className="muted">
          Тут можна спокійно готуватися до тестів: відповідати, помилятися й повторювати, доки все не стане знайомим.
          Прогрес зберігається автоматично.
        </p>
      </div>
      <div className="pg-modes">
        {MODES.map((m) => (
          <div key={m.title} className="pg-mode">
            <span className="pg-mode-icon">
              <Icon name={m.icon} />
            </span>
            <div>
              <b>{m.title}</b>
              <span>{m.text}</span>
            </div>
          </div>
        ))}
      </div>
      {start && (
        <Link to={start.to} className="btn btn-primary pg-cta">
          <Icon name="sparkles" />
          Почати перший тест
        </Link>
      )}
    </section>
  )
}

function SubjectCard({ subject }: { subject: Subject }) {
  const { cards } = useProgress()
  const m = mastery(cards, subjectItemIds(subject, content.sets, content.glossaries))
  const sets = subject.setIds.map(getSet).filter((s) => s !== undefined)
  const glossaries = subject.glossaryIds.map(getGlossary).filter((g) => g !== undefined)
  const learned = (ids: string[]) => percent(masteryShare(mastery(cards, ids)))

  return (
    <article className="card">
      <div className="pg-subject-head">
        <span className="pg-subject-emoji" aria-hidden="true">
          {subject.emoji}
        </span>
        <div>
          <h3 className="pg-subject-title">
            <Link to={routes.subject(subject.id)}>{subject.title}</Link>
          </h3>
          <span className="muted small">Вивчено {percent(masteryShare(m))}</span>
        </div>
      </div>
      <MasteryBar mastery={m} />
      <div className="pg-subject-rows">
        {sets.map((s) => (
          <div key={s.id} className="pg-subject-row">
            <Link to={routes.set(s.id)}>
              {s.title}
              <span className="muted small"> · {learned(setItemIds(s))}</span>
            </Link>
            <div className="row">
              <Link to={routes.practice(s.id)} className="btn btn-soft">
                Тренування
              </Link>
              <Link to={routes.exam(s.id)} className="btn">
                Іспит
              </Link>
            </div>
          </div>
        ))}
        {glossaries.map((g) => (
          <div key={g.id} className="pg-subject-row">
            <Link to={routes.glossary(g.id)}>
              {g.title}
              <span className="muted small"> · {learned(glossaryItemIds(g))}</span>
            </Link>
            <div className="row">
              <Link to={routes.flashcards(g.id)} className="btn btn-soft">
                Картки
              </Link>
              <Link to={routes.termsQuiz(g.id)} className="btn">
                Тест
              </Link>
            </div>
          </div>
        ))}
      </div>
    </article>
  )
}
