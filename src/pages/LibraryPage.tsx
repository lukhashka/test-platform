import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { ScoreText } from '../components/ScoreText'
import { count, percent } from '../components/format'
import { content, getGlossary, getSet } from '../content'
import { glossaryItemIds, lastAttemptFor, mastery, masteryShare, setItemIds } from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Glossary, TestSet } from '../types'

export function LibraryPage() {
  return (
    <div className="pg">
      <header className="pg-head">
        <h1>Тести й терміни</h1>
        <p>Обери, з чого почати сьогодні.</p>
      </header>

      {content.subjects.length === 0 && (
        <div className="card">
          <EmptyState emoji="📚" title="Матеріалів поки немає">
            Скоро тут з’являться тести.
          </EmptyState>
        </div>
      )}

      {content.subjects.map((subject) => {
        const sets = subject.setIds.map(getSet).filter((s) => s !== undefined)
        const glossaries = subject.glossaryIds.map(getGlossary).filter((g) => g !== undefined)
        return (
          <section key={subject.id} className="pg-section">
            <div className="pg-subject-head">
              <span className="pg-subject-emoji" aria-hidden="true">
                {subject.emoji}
              </span>
              <h2>{subject.title}</h2>
            </div>
            <div className="pg-lib-grid">
              {sets.map((s) => (
                <SetCard key={s.id} set={s} />
              ))}
              {glossaries.map((g) => (
                <GlossaryCard key={g.id} glossary={g} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function SetCard({ set }: { set: TestSet }) {
  const { cards, attempts } = useProgress()
  const m = mastery(cards, setItemIds(set))
  const last = lastAttemptFor(attempts, set.id, ['practice', 'exam'])
  return (
    <Link to={`/set/${set.id}`} className="card pg-lib-card">
      <span className="pg-lib-kind">Тест</span>
      <h3>
        {set.title}
        <Icon name="chevronRight" />
      </h3>
      <div className="pg-link-meta">
        <span>{count(set.questions.length, 'питання', 'питання', 'питань')}</span>
        <span>вивчено {percent(masteryShare(m))}</span>
        {last && (
          <span>
            останній результат <ScoreText score={last.score} />
          </span>
        )}
      </div>
      <MasteryBar mastery={m} />
    </Link>
  )
}

function GlossaryCard({ glossary }: { glossary: Glossary }) {
  const { cards } = useProgress()
  const m = mastery(cards, glossaryItemIds(glossary))
  return (
    <Link to={`/glossary/${glossary.id}`} className="card pg-lib-card">
      <span className="pg-lib-kind">Терміни</span>
      <h3>
        {glossary.title}
        <Icon name="chevronRight" />
      </h3>
      <div className="pg-link-meta">
        <span>{count(glossary.terms.length, 'термін', 'терміни', 'термінів')}</span>
        <span>{count(glossary.sections.length, 'розділ', 'розділи', 'розділів')}</span>
        <span>вивчено {percent(masteryShare(m))}</span>
      </div>
      <MasteryBar mastery={m} />
    </Link>
  )
}
