import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import type { TestSet } from '../../types'
import { store, useProgress, useSettings } from '../../lib/store'
import { routes } from '../../lib/routes'
import type { SessionItem } from './engine'
import { readPracticeUrl, useQuizSet } from './query'
import { SOURCE_LABELS, attemptConfigOf, buildQuestionItems, questionPool, sessionConfigFrom, sourceCounts } from './session'
import { EmptyState, MissingContent } from './components/EmptyState'
import { InstantRun } from './components/InstantRun'
import { SessionSetup } from './components/SessionSetup'
import { UnverifiedChip } from '../../components/UnverifiedChip'
import './quiz.css'

export function PracticePage() {
  const location = useLocation()
  const set = useQuizSet()
  if (!set) return <MissingContent title="Тест не знайдено" />
  // a new navigation (other filter, "Ще раз") starts a fresh session
  return <PracticeSession key={location.key} set={set} />
}

const EMPTY_TEXT = {
  all: ['🌿', 'Немає питань', 'За цими умовами нічого не знайшлося.'],
  wrong: ['🌸', 'Помилок немає', 'Усі питання, де траплялися помилки, вже засвоєні.'],
  new: ['🌿', 'Нових питань немає', 'Усі питання цього тесту вже траплялися.'],
  starred: ['⭐', 'Позначених питань немає', 'Познач складні питання зірочкою ☆ під час тренування.'],
} as const

function PracticeSession({ set }: { set: TestSet }) {
  const [params] = useSearchParams()
  const settings = useSettings()
  const { cards } = useProgress()
  const url = readPracticeUrl(params)
  const [config, setConfig] = useState(() => sessionConfigFrom(settings, 'practice', url.only ?? 'all'))
  // explicit question ids ("Пройти помилки ще раз") or no start sheet → straight in
  const direct = !!url.ids || !settings.practiceSetupScreen
  const build = () => buildQuestionItems([set], store.getState().cards, config, url.ids)
  const [items, setItems] = useState<SessionItem[] | null>(() => (direct ? build() : null))

  if (!items) {
    return (
      <SessionSetup
        kind="practice"
        chip="Тренування"
        title={set.title}
        config={config}
        onChange={setConfig}
        available={questionPool([set], cards, config).length}
        sourceCounts={sourceCounts([set], cards, config)}
        hasNumbers
        startLabel="Почати"
        onStart={() => setItems(build())}
      />
    )
  }

  if (items.length === 0) {
    const [emoji, title, text] = EMPTY_TEXT[url.ids ? 'all' : config.source]
    return (
      <EmptyState
        emoji={emoji}
        title={title}
        actions={
          <>
            <Link className="btn btn-primary" to={routes.practice(set.id)}>
              Усі питання
            </Link>
            <Link className="btn btn-soft" to={routes.set(set.id)}>
              До тесту
            </Link>
          </>
        }
      >
        {text}
      </EmptyState>
    )
  }

  const label = url.ids ? 'Вибрані питання' : config.source !== 'all' ? SOURCE_LABELS[config.source] : 'Тренування'
  return (
    <InstantRun
      items={items}
      mode="practice"
      setId={set.id}
      title={set.title}
      badge={<span className="chip">{label}</span>}
      titleExtra={set.unverified ? <UnverifiedChip /> : undefined}
      exitTo={routes.set(set.id)}
      config={config}
      attemptConfig={attemptConfigOf(config, 'practice')}
    />
  )
}
