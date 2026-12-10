import { useDeferredValue, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { BackLink } from '../components/BackLink'
import { EmptyState } from '../components/EmptyState'
import { Highlight } from '../components/Highlight'
import { Icon } from '../components/Icon'
import { MasteryBar } from '../components/MasteryBar'
import { StatusChip } from '../components/StatusChip'
import { count, percent } from '../components/format'
import { useDueCount } from '../components/hooks'
import { getGlossary, getSubject } from '../content'
import { cardStatus } from '../lib/srs'
import { glossaryItemIds, mastery, masteryShare } from '../lib/stats'
import { useProgress } from '../lib/store'
import type { CardState, Glossary, Term } from '../types'
import { MissingContent } from './NotFoundPage'

export function GlossaryPage() {
  const { glossaryId = '' } = useParams()
  const glossary = getGlossary(glossaryId)
  if (!glossary) {
    return <MissingContent title="Такого словника не знайдено" text="Можливо, його перейменували. Оберіть зі списку." />
  }
  return <GlossaryView glossary={glossary} />
}

const termsLabel = (n: number) => count(n, 'термін', 'терміни', 'термінів')

function GlossaryView({ glossary }: { glossary: Glossary }) {
  const { cards } = useProgress()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const q = useDeferredValue(query.trim().toLowerCase())
  const ids = useMemo(() => new Set(glossaryItemIds(glossary)), [glossary])
  const due = useDueCount(ids)
  const m = mastery(cards, [...ids])
  const subject = getSubject(glossary.subjectId)

  const sections = useMemo(
    () =>
      glossary.sections.map((name) => ({
        name,
        terms: glossary.terms.filter(
          (t) => t.section === name && (!q || `${t.term} ${t.definition}`.toLowerCase().includes(q)),
        ),
      })),
    [glossary, q],
  )
  const visible = sections.filter((s) => s.terms.length > 0)

  const toggle = (name: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })

  return (
    <div className="pg">
      <BackLink to="/library">{subject?.title ?? 'Усі матеріали'}</BackLink>
      <header className="pg-head">
        <h1>{glossary.title}</h1>
        <p>
          {termsLabel(glossary.terms.length)} · {count(glossary.sections.length, 'розділ', 'розділи', 'розділів')} ·
          вивчено {percent(masteryShare(m))}
        </p>
      </header>

      <div className="card stack">
        <MasteryBar mastery={m} legend />
        <div className="row">
          <Link to={`/flashcards/${glossary.id}`} className="btn btn-primary">
            <Icon name="cards" /> Картки
          </Link>
          <Link to={`/terms-quiz/${glossary.id}`} className="btn btn-soft">
            <Icon name="target" /> Тест
          </Link>
          {due > 0 && (
            <Link to={`/review?set=${glossary.id}`} className="btn">
              <Icon name="repeat" /> Повторити {due}
            </Link>
          )}
        </div>
      </div>

      <label className="pg-search">
        <Icon name="search" size={18} />
        <input
          className="input"
          type="search"
          placeholder="Пошук терміна або слова з визначення"
          aria-label="Пошук термінів"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      {visible.length === 0 ? (
        <EmptyState compact emoji="🔍" title="Нічого не знайдено">
          Спробуй інше слово.
        </EmptyState>
      ) : (
        <div className="stack">
          {visible.map((s) => (
            <Section
              key={s.name}
              glossaryId={glossary.id}
              name={s.name}
              terms={s.terms}
              cards={cards}
              expanded={!!q || open.has(s.name)}
              onToggle={() => toggle(s.name)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface SectionProps {
  glossaryId: string
  name: string
  terms: Term[]
  cards: Record<string, CardState>
  expanded: boolean
  onToggle(): void
}

function Section({ glossaryId, name, terms, cards, expanded, onToggle }: SectionProps) {
  const m = mastery(cards, terms.map((t) => t.id))
  const bodyId = `sec-${glossaryId}-${name}`.replace(/\s+/g, '-')
  const param = encodeURIComponent(name)
  return (
    <section className="card pg-gsec">
      <button type="button" className="pg-gsec-head" aria-expanded={expanded} aria-controls={bodyId} onClick={onToggle}>
        <span className="pg-gsec-title">
          <b>{name}</b>
          <span className="muted small">
            {termsLabel(terms.length)} · вивчено {percent(masteryShare(m))}
          </span>
        </span>
        <Icon name="chevronDown" />
      </button>
      {expanded && (
        <div id={bodyId} className="pg-gsec-body">
          <div className="pg-gsec-actions">
            <Link to={`/flashcards/${glossaryId}?section=${param}`} className="btn btn-soft">
              <Icon name="cards" /> Картки
            </Link>
            <Link to={`/terms-quiz/${glossaryId}?section=${param}`} className="btn">
              <Icon name="target" /> Тест
            </Link>
          </div>
          <ul className="pg-terms">
            {terms.map((t) => (
              <li key={t.id} className="pg-term">
                <div className="pg-term-head">
                  <b>{t.term}</b>
                  <StatusChip status={cardStatus(cards[t.id])} />
                </div>
                <p>
                  <Highlight text={t.definition} phrases={t.keyPhrases} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
