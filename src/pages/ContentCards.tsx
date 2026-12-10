import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { ScoreText } from '../components/ScoreText'
import { SubjectChip } from '../components/SubjectChip'
import { count, percent } from '../components/format'
import { getSubject } from '../content'
import { routes } from '../lib/routes'
import { glossaryItemIds, lastAttemptFor, mastery, masteryShare, setItemIds } from '../lib/stats'
import { useProgress } from '../lib/store'
import type { Glossary, TestSet } from '../types'

/** Library / subject-page card of a test set. `showSubject` adds the "⚖️ Господарське право" chip. */
export function SetCard({ set, showSubject }: { set: TestSet; showSubject?: boolean }) {
  const { cards, attempts } = useProgress()
  const m = mastery(cards, setItemIds(set))
  const last = lastAttemptFor(attempts, set.id, ['practice', 'exam'])
  const subject = showSubject ? getSubject(set.subjectId) : undefined
  return (
    <Link to={routes.set(set.id)} className="card pg-lib-card">
      <span className="pg-lib-top">
        {subject && <SubjectChip subject={subject} link={false} />}
        <span className="pg-lib-kind">Тест</span>
      </span>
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

/** Library / subject-page card of a glossary. */
export function GlossaryCard({ glossary, showSubject }: { glossary: Glossary; showSubject?: boolean }) {
  const { cards } = useProgress()
  const m = mastery(cards, glossaryItemIds(glossary))
  const subject = showSubject ? getSubject(glossary.subjectId) : undefined
  return (
    <Link to={routes.glossary(glossary.id)} className="card pg-lib-card">
      <span className="pg-lib-top">
        {subject && <SubjectChip subject={subject} link={false} />}
        <span className="pg-lib-kind">Терміни</span>
      </span>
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
