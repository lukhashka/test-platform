import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { TestSet } from '../../types'
import { store, useProgress, useSettings } from '../../lib/store'
import { routes } from '../../lib/routes'
import type { SessionItem } from './engine'
import { useQuizSet } from './query'
import { attemptConfigOf, buildQuestionItems, questionPool, sessionConfigFrom, sourceCounts } from './session'
import { EmptyState, MissingContent } from './components/EmptyState'
import { ExamRun } from './components/ExamRun'
import { ExamSetup } from './components/ExamSetup'
import './quiz.css'

export function ExamPage() {
  const location = useLocation()
  const set = useQuizSet()
  if (!set) return <MissingContent title="Тест не знайдено" />
  if (set.questions.length === 0) return <EmptyState emoji="📭" title="У цьому тесті ще немає питань" />
  return <Exam key={location.key} set={set} />
}

function Exam({ set }: { set: TestSet }) {
  const settings = useSettings()
  const { cards } = useProgress()
  const [config, setConfig] = useState(() => sessionConfigFrom(settings, 'exam'))
  const [items, setItems] = useState<SessionItem[] | null>(null)

  if (!items) {
    return (
      <ExamSetup
        title={set.title}
        config={config}
        onChange={setConfig}
        available={questionPool([set], cards, config).length}
        sourceCounts={sourceCounts([set], cards, config)}
        hasNumbers
        onStart={() => setItems(buildQuestionItems([set], store.getState().cards, config))}
      />
    )
  }
  return (
    <ExamRun
      title={set.title}
      setId={set.id}
      exitTo={routes.set(set.id)}
      items={items}
      config={config}
      attemptConfig={attemptConfigOf(config, 'exam')}
    />
  )
}
