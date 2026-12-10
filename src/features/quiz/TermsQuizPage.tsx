import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Glossary } from '../../types'
import { store, useProgress, useSettings } from '../../lib/store'
import { routes } from '../../lib/routes'
import { orderAndTrim, prepareTerm, type SessionItem, type TermDirection } from './engine'
import { termsOf } from './lookup'
import { readSection, sectionParams, useQuizGlossary } from './query'
import { SOURCE_LABELS, attemptConfigOf, sessionConfigFrom, termPool, termSourceCounts } from './session'
import { EmptyState, MissingContent } from './components/EmptyState'
import { InstantRun } from './components/InstantRun'
import { Segmented } from './components/Segmented'
import { SessionSetup } from './components/SessionSetup'
import { SectionSelect, SetupField } from './components/Setup'
import './quiz.css'

type DirectionChoice = TermDirection | 'mixed'

const DIRECTIONS: { value: DirectionChoice; label: string }[] = [
  { value: 'def-to-term', label: 'Визначення → термін' },
  { value: 'term-to-def', label: 'Термін → визначення' },
  { value: 'mixed', label: 'Змішано' },
]

export function TermsQuizPage() {
  const glossary = useQuizGlossary()
  if (!glossary) return <MissingContent title="Терміни не знайдено" />
  return <TermsQuiz key={glossary.id} glossary={glossary} />
}

function TermsQuiz({ glossary }: { glossary: Glossary }) {
  const settings = useSettings()
  const { cards } = useProgress()
  const [params, setParams] = useSearchParams()
  const section = readSection(params)
  const sectionTerms = termsOf(glossary, section)
  const [direction, setDirection] = useState<DirectionChoice>('def-to-term')
  const [config, setConfig] = useState(() => sessionConfigFrom(settings, 'terms'))
  const [items, setItems] = useState<SessionItem[] | null>(null)

  if (items) {
    return (
      <InstantRun
        items={items}
        mode="terms-quiz"
        setId={glossary.id}
        title={glossary.title}
        badge={<span className="chip">{section ?? (config.source !== 'all' ? SOURCE_LABELS[config.source] : 'Вгадай термін')}</span>}
        exitTo={routes.glossary(glossary.id)}
        config={config}
        attemptConfig={attemptConfigOf(config, 'terms')}
      />
    )
  }

  if (glossary.terms.length < 2) {
    return <EmptyState emoji="🗂️" title="Замало термінів для вікторини" />
  }

  const pool = termPool(sectionTerms, cards, config.source)

  function start() {
    const chosen = orderAndTrim(termPool(sectionTerms, store.getState().cards, config.source), config.count, config.shuffleQuestions)
    setItems(
      chosen.map((term) => {
        const dir: TermDirection =
          direction === 'mixed' ? (Math.random() < 0.5 ? 'def-to-term' : 'term-to-def') : direction
        return prepareTerm(term, glossary.id, glossary.terms, dir)
      }),
    )
  }

  return (
    <SessionSetup
      kind="terms"
      chip="Вгадай термін"
      title={glossary.title}
      intro={<p className="muted">4 варіанти відповіді; після відповіді — правильний термін і повне визначення.</p>}
      top={
        <>
          <SectionSelect
            glossary={glossary}
            value={section}
            onChange={(s) => setParams(sectionParams(s), { replace: true })}
          />
          <SetupField label="Напрям">
            <Segmented label="Напрям" options={DIRECTIONS} value={direction} onChange={setDirection} />
          </SetupField>
        </>
      }
      config={config}
      onChange={setConfig}
      available={pool.length}
      sourceCounts={termSourceCounts(sectionTerms, cards)}
      hasNumbers={false}
      startLabel="Почати"
      onStart={start}
    />
  )
}
