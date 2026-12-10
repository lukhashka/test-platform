import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import type { Glossary } from '../../types'
import { getGlossary } from '../../content'
import { useSettings } from '../../lib/store'
import { prepareTerm, shuffle, type SessionItem, type TermDirection } from './engine'
import { termsOf } from './lookup'
import { EmptyState, MissingContent } from './components/EmptyState'
import { InstantRun } from './components/InstantRun'
import { Segmented } from './components/Segmented'
import { SectionSelect, SetupField } from './components/Setup'
import './quiz.css'
import { routes } from '../../lib/routes'

type DirectionChoice = TermDirection | 'mixed'

const DIRECTIONS: { value: DirectionChoice; label: string }[] = [
  { value: 'def-to-term', label: 'Визначення → термін' },
  { value: 'term-to-def', label: 'Термін → визначення' },
  { value: 'mixed', label: 'Змішано' },
]

export function TermsQuizPage() {
  const { glossaryId = '' } = useParams()
  const glossary = getGlossary(glossaryId)
  if (!glossary) return <MissingContent title="Терміни не знайдено" />
  return <TermsQuiz key={glossary.id} glossary={glossary} />
}

function TermsQuiz({ glossary }: { glossary: Glossary }) {
  const settings = useSettings()
  const [params, setParams] = useSearchParams()
  const section = params.get('section')
  const pool = termsOf(glossary, section)
  const [direction, setDirection] = useState<DirectionChoice>('def-to-term')
  const [count, setCount] = useState(20)
  const [items, setItems] = useState<SessionItem[] | null>(null)

  if (items) {
    return (
      <InstantRun
        items={items}
        mode="terms-quiz"
        setId={glossary.id}
        title={glossary.title}
        badge={<span className="chip">{section ?? 'Вгадай термін'}</span>}
        exitTo={routes.glossary(glossary.id)}
        showHintCount={false}
      />
    )
  }

  const countOptions = [
    ...[10, 20].filter((n) => n < pool.length).map((n) => ({ value: n, label: String(n) })),
    { value: 0, label: `Усі (${pool.length})` },
  ]
  const effectiveCount = countOptions.some((o) => o.value === count) ? count : 0

  function start() {
    const ordered = settings.shuffleQuestions ? shuffle(pool) : pool
    const chosen = effectiveCount > 0 ? ordered.slice(0, effectiveCount) : ordered
    setItems(
      chosen.map((term) => {
        const dir: TermDirection =
          direction === 'mixed' ? (Math.random() < 0.5 ? 'def-to-term' : 'term-to-def') : direction
        return prepareTerm(term, glossary.id, glossary.terms, dir)
      }),
    )
  }

  if (glossary.terms.length < 2) {
    return <EmptyState emoji="🗂️" title="Замало термінів для вікторини" />
  }

  return (
    <div className="qz-page">
      <section className="card qz-setup">
        <span className="chip">Вгадай термін</span>
        <h1 className="qz-title">{glossary.title}</h1>
        <p className="muted">4 варіанти відповіді, одразу видно правильну відповідь і повне визначення.</p>
        <SectionSelect
          glossary={glossary}
          value={section}
          onChange={(s) => setParams(s ? { section: s } : {}, { replace: true })}
        />
        <SetupField label="Напрям">
          <Segmented label="Напрям" options={DIRECTIONS} value={direction} onChange={setDirection} />
        </SetupField>
        <SetupField label="Кількість питань">
          <Segmented label="Кількість питань" options={countOptions} value={effectiveCount} onChange={setCount} />
        </SetupField>
        <button type="button" className="btn btn-primary btn-block" onClick={start} disabled={pool.length === 0}>
          Почати
        </button>
      </section>
    </div>
  )
}
