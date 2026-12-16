import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { count, percent } from '../components/format'
import { content, getGlossary, getGuide, getSet } from '../content'
import { routes } from '../lib/routes'
import { mastery, masteryShare, subjectItemIds } from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Subject } from '../types'
import { GlossaryCard, GuideCard, SetCard } from './ContentCards'

export function LibraryPage() {
  return (
    <div className="pg">
      <header className="pg-head">
        <h1>Предмети</h1>
        <p>Тести й терміни за предметами. Обери, з чого почати сьогодні.</p>
      </header>

      {content.subjects.length === 0 && (
        <div className="card">
          <EmptyState emoji="📚" title="Матеріалів поки немає">
            Скоро тут з’являться тести.
          </EmptyState>
        </div>
      )}

      {content.subjects.map((subject) => (
        <SubjectSection key={subject.id} subject={subject} />
      ))}
    </div>
  )
}

function SubjectSection({ subject }: { subject: Subject }) {
  const { cards } = useProgress()
  const sets = subject.setIds.map(getSet).filter((s) => s !== undefined)
  const glossaries = subject.glossaryIds.map(getGlossary).filter((g) => g !== undefined)
  const guides = (subject.guideIds ?? []).map(getGuide).filter((g) => g !== undefined)
  const m = mastery(cards, subjectItemIds(subject, content.sets, content.glossaries))
  const headingId = `subject-${subject.id}`
  return (
    <section className="pg-section" aria-labelledby={headingId}>
      <Link to={routes.subject(subject.id)} className="pg-subject-banner">
        <span className="pg-subject-emoji" aria-hidden="true">
          {subject.emoji}
        </span>
        <span className="pg-subject-banner-text">
          <h2 id={headingId}>{subject.title}</h2>
          <span className="muted small">
            {count(sets.length, 'тест', 'тести', 'тестів')}
            {glossaries.length > 0 && ` · ${count(glossaries.length, 'словник', 'словники', 'словників')}`}
            {guides.length > 0 && ` · ${count(guides.length, 'інструкція', 'інструкції', 'інструкцій')}`} · вивчено{' '}
            {percent(masteryShare(m))}
          </span>
        </span>
        <Icon name="chevronRight" />
      </Link>
      <div className="pg-lib-grid">
        {guides.map((g) => (
          <GuideCard key={g.id} guide={g} showSubject />
        ))}
        {sets.map((s) => (
          <SetCard key={s.id} set={s} showSubject />
        ))}
        {glossaries.map((g) => (
          <GlossaryCard key={g.id} glossary={g} showSubject />
        ))}
      </div>
    </section>
  )
}
