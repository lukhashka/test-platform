import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { count, percent } from '../components/format'
import { useNow } from '../components/hooks'
import { content, getGlossary, getGuide, getSet } from '../content'
import { routes, useRouteSubject } from '../lib/routes'
import {
  dueCount,
  glossaryItemIds,
  lastStudied,
  mastery,
  masteryShare,
  setItemIds,
  subjectItemIds,
  wrongItemIds,
} from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Subject } from '../types'
import { GlossaryCard, GuideCard, SetCard } from './ContentCards'
import { MissingContent } from './NotFoundPage'

/** /<subject>: everything of one subject — sets, glossaries, mastery, quick actions. */
export function SubjectPage() {
  const subject = useRouteSubject()
  if (!subject) {
    return <MissingContent title="Такого предмета не знайдено" text="Можливо, посилання застаріло. Оберіть предмет зі списку." />
  }
  return <SubjectView subject={subject} />
}

interface QuickAction {
  to: string
  icon: IconName
  title: string
  sub: string
  primary?: boolean
}

function SubjectView({ subject }: { subject: Subject }) {
  const { cards, attempts } = useProgress()
  const now = useNow()
  const sets = subject.setIds.map(getSet).filter((s) => s !== undefined)
  const glossaries = subject.glossaryIds.map(getGlossary).filter((g) => g !== undefined)
  const guides = (subject.guideIds ?? []).map(getGuide).filter((g) => g !== undefined)
  const ids = useMemo(() => subjectItemIds(subject, content.sets, content.glossaries), [subject])
  const m = mastery(cards, ids)
  const questions = sets.reduce((n, s) => n + s.questions.length, 0)
  const terms = glossaries.reduce((n, g) => n + g.terms.length, 0)

  const actions: QuickAction[] = []
  // Continue where she stopped in this subject, else start with the first set.
  const sourceIds = new Set([...subject.setIds, ...subject.glossaryIds])
  const last = lastStudied(attempts.filter((a) => a.setId && sourceIds.has(a.setId)))
  const lastSet = last?.setId ? getSet(last.setId) : undefined
  const lastGlossary = last?.setId ? getGlossary(last.setId) : undefined
  if (lastGlossary) {
    actions.push({ to: routes.flashcards(lastGlossary.id), icon: 'play', title: 'Продовжити', sub: lastGlossary.title, primary: true })
  } else if (lastSet ?? sets[0]) {
    const s = (lastSet ?? sets[0])!
    actions.push({ to: routes.practice(s.id), icon: 'play', title: last ? 'Продовжити' : 'Почати', sub: s.title, primary: true })
  }
  // Review: the source with the most cards due right now.
  const dueBySource = [
    ...sets.map((s) => ({ id: s.id, n: dueCount(cards, now, new Set(setItemIds(s))) })),
    ...glossaries.map((g) => ({ id: g.id, n: dueCount(cards, now, new Set(glossaryItemIds(g))) })),
  ].sort((a, b) => b.n - a.n)
  const due = dueBySource.reduce((n, d) => n + d.n, 0)
  if (due > 0) {
    const top = dueBySource[0]
    const title = getSet(top.id)?.title ?? getGlossary(top.id)?.title ?? ''
    actions.push({
      to: routes.review(top.id),
      icon: 'repeat',
      title: 'Повторення',
      sub: `${count(top.n, 'картка', 'картки', 'карток')} · ${title}`,
    })
  }
  const withMistakes = sets
    .map((s) => ({ set: s, n: wrongItemIds(cards, setItemIds(s)).length }))
    .sort((a, b) => b.n - a.n)[0]
  if (withMistakes && withMistakes.n > 0) {
    actions.push({
      to: routes.practice(withMistakes.set.id, { only: 'wrong' }),
      icon: 'target',
      title: 'Робота над помилками',
      sub: `${count(withMistakes.n, 'питання', 'питання', 'питань')} · ${withMistakes.set.title}`,
    })
  }
  if (sets[0]) {
    actions.push({ to: routes.exam(sets[0].id), icon: 'timer', title: 'Іспит', sub: sets[0].title })
  }
  if (glossaries[0]) {
    actions.push({ to: routes.flashcards(glossaries[0].id), icon: 'cards', title: 'Картки', sub: glossaries[0].title })
  }

  return (
    <div className="pg">
      <header className="pg-head pg-subject-hero">
        <span className="pg-subject-emoji pg-subject-emoji-lg" aria-hidden="true">
          {subject.emoji}
        </span>
        <div>
          <span className="pg-eyebrow">Предмет</span>
          <h1>{subject.title}</h1>
          <p>
            {[
              sets.length > 0 && count(questions, 'питання', 'питання', 'питань'),
              glossaries.length > 0 && count(terms, 'термін', 'терміни', 'термінів'),
              `вивчено ${percent(masteryShare(m))}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </header>

      <div className="card">
        <MasteryBar mastery={m} legend />
      </div>

      {actions.length > 0 && (
        <section className="pg-mode-grid" aria-label="Швидкі дії">
          {actions.map((a) => (
            <Link key={a.title} to={a.to} className={a.primary ? 'pg-mode-btn is-primary' : 'pg-mode-btn'}>
              <Icon name={a.icon} size={22} />
              <b>{a.title}</b>
              <span>{a.sub}</span>
            </Link>
          ))}
        </section>
      )}

      {guides.length > 0 && (
        <section className="pg-section">
          <div className="pg-section-head">
            <h2>Інструкції</h2>
            <span className="muted small">прочитай перед тренажером</span>
          </div>
          <div className="pg-lib-grid">
            {guides.map((g) => (
              <GuideCard key={g.id} guide={g} />
            ))}
          </div>
        </section>
      )}

      {sets.length > 0 && (
        <section className="pg-section">
          <div className="pg-section-head">
            <h2>Тести</h2>
            <span className="muted small">{count(sets.length, 'набір', 'набори', 'наборів')}</span>
          </div>
          <div className="pg-lib-grid">
            {sets.map((s) => (
              <SetCard key={s.id} set={s} />
            ))}
          </div>
        </section>
      )}

      {glossaries.length > 0 && (
        <section className="pg-section">
          <div className="pg-section-head">
            <h2>Терміни</h2>
            <span className="muted small">{count(terms, 'термін', 'терміни', 'термінів')}</span>
          </div>
          <div className="pg-lib-grid">
            {glossaries.map((g) => (
              <GlossaryCard key={g.id} glossary={g} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
