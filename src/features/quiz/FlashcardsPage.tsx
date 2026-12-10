import { useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import type { AnswerLog, Glossary, Term } from '../../types'
import { getGlossary } from '../../content'
import { store, useSettings } from '../../lib/store'
import { shuffle, type TermDirection } from './engine'
import { useAttemptSaver, useHotkeys } from './hooks'
import { termsOf } from './lookup'
import { EmptyState, MissingContent } from './components/EmptyState'
import { Highlighted } from './components/Highlighted'
import { Segmented } from './components/Segmented'
import { SectionSelect } from './components/Setup'
import { SwipeCard } from './components/SwipeCard'
import './quiz.css'
import { routes } from '../../lib/routes'

const DIRECTIONS: { value: TermDirection; label: string }[] = [
  { value: 'term-to-def', label: 'Термін → визначення' },
  { value: 'def-to-term', label: 'Визначення → термін' },
]

export function FlashcardsPage() {
  const { glossaryId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const glossary = getGlossary(glossaryId)
  if (!glossary) return <MissingContent title="Терміни не знайдено" />
  const section = params.get('section')
  const changeSection = (s: string | null) => setParams(s ? { section: s } : {}, { replace: true })
  // another section starts a new deck
  return <Deck key={`${glossary.id}|${section ?? ''}`} glossary={glossary} section={section} onSection={changeSection} />
}

interface DeckProps {
  glossary: Glossary
  section: string | null
  onSection: (section: string | null) => void
}

function Deck({ glossary, section, onSection }: DeckProps) {
  const settings = useSettings()
  const [logs, setLogs] = useState<AnswerLog[]>([])
  const { startedAt, finish } = useAttemptSaver({
    mode: 'flashcards',
    setId: glossary.id,
    exitTo: routes.glossary(glossary.id),
    progress: logs,
  })
  const [deck, setDeck] = useState<Term[]>(() => {
    const pool = termsOf(glossary, section)
    return settings.shuffleQuestions ? shuffle(pool) : pool
  })
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [direction, setDirection] = useState<TermDirection>('term-to-def')
  const shownAt = useRef(startedAt)

  const card = deck[index] as Term | undefined
  const known = logs.filter((l) => l.correct).length

  function answer(knew: boolean) {
    if (!card) return
    const now = Date.now()
    store.recordAnswer(card.id, glossary.id, knew, now)
    const done = [...logs, { itemId: card.id, correct: knew, score: knew ? 1 : 0, at: now, ms: now - shownAt.current }]
    if (index + 1 >= deck.length) return finish(done)
    setLogs(done)
    setIndex(index + 1)
    setFlipped(false)
    shownAt.current = now
  }

  function reshuffle() {
    setDeck([...deck.slice(0, index), ...shuffle(deck.slice(index))])
    setFlipped(false)
  }

  useHotkeys(
    (e) => {
      if (e.key === ' ' || e.key === 'Enter') setFlipped((f) => !f)
      else if (e.key === 'ArrowRight') answer(true)
      else if (e.key === 'ArrowLeft') answer(false)
      else return
      e.preventDefault()
    },
    !!card,
  )

  const toolbar = (
    <div className="card qz-toolbar">
      <SectionSelect glossary={glossary} value={section} onChange={onSection} />
      <Segmented label="Напрям" options={DIRECTIONS} value={direction} onChange={setDirection} />
    </div>
  )

  if (!card) {
    return (
      <div className="qz-page">
        {toolbar}
        <EmptyState emoji="🗂️" title="Тут поки немає термінів" />
      </div>
    )
  }

  const termFace = (
    <>
      <span className="qz-flash-kicker">Термін</span>
      <strong className="qz-flash-term">{card.term}</strong>
      <span className="chip chip-muted">{card.section}</span>
    </>
  )
  const defFace = (
    <>
      <span className="qz-flash-kicker">Визначення</span>
      <p className="qz-flash-def">
        <Highlighted text={card.definition} phrases={card.keyPhrases} />
      </p>
    </>
  )

  return (
    <div className="qz-page">
      <div className="qz-run-head">
        <div className="qz-run-title">
          <h1 className="qz-title">{glossary.title}</h1>
          <span className="chip">Картки</span>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => finish(logs)}>
          Завершити
        </button>
      </div>
      {toolbar}

      <div className="qz-shell-meta">
        <span className="qz-shell-label">
          {index + 1} з {deck.length}
        </span>
        <span className="qz-tally">
          <span className="chip chip-ok">Знаю {known}</span>
          <span className="chip chip-bad">Ще вчу {logs.length - known}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reshuffle} aria-label="Перемішати решту карток">
            🔀
          </button>
        </span>
      </div>
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${(index / deck.length) * 100}%` }} />
      </div>

      <div key={card.id} className="qz-enter">
        <SwipeCard
          front={direction === 'term-to-def' ? termFace : defFace}
          back={direction === 'term-to-def' ? defFace : termFace}
          flipped={flipped}
          onFlip={() => setFlipped(!flipped)}
          onSwipe={(dir) => answer(dir === 'right')}
        />
      </div>
      <p className="qz-hint-line muted small qz-center">Торкнись, щоб перевернути · свайп вправо — «Знаю», вліво — «Ще вчу»</p>

      <div className="qz-actions qz-actions-pair">
        <button type="button" className="btn qz-btn-learn" onClick={() => answer(false)}>
          Ще вчу <kbd className="qz-kbd">←</kbd>
        </button>
        <button type="button" className="btn qz-btn-know" onClick={() => answer(true)}>
          Знаю <kbd className="qz-kbd">→</kbd>
        </button>
      </div>
    </div>
  )
}
