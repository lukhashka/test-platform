import { useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import type { TestSet } from '../../types'
import { getSet } from '../../content'
import { store, useSettings } from '../../lib/store'
import { prepareQuestion, selectQuestions, shuffle, type PracticeFilter } from './engine'
import { EmptyState, MissingContent } from './components/EmptyState'
import { InstantRun } from './components/InstantRun'
import './quiz.css'
import { routes } from '../../lib/routes'

export function PracticePage() {
  const { setId = '' } = useParams()
  const location = useLocation()
  const set = getSet(setId)
  if (!set) return <MissingContent title="Тест не знайдено" />
  // a new navigation (other filter, "Ще раз") starts a fresh session
  return <PracticeSession key={location.key} set={set} />
}

function parseFilter(params: URLSearchParams): PracticeFilter {
  const only = params.get('only')
  const ids = params.get('ids')?.split(',').filter(Boolean)
  return { only: only === 'wrong' || only === 'new' ? only : undefined, ids: ids?.length ? ids : undefined }
}

const FILTER_LABELS = { wrong: 'Лише помилки', new: 'Лише нові', ids: 'Вибрані питання' }

function PracticeSession({ set }: { set: TestSet }) {
  const [params] = useSearchParams()
  const settings = useSettings()
  const filter = parseFilter(params)
  const [items] = useState(() => {
    const questions = selectQuestions(set.questions, store.getState().cards, filter)
    const ordered = settings.shuffleQuestions ? shuffle(questions) : questions
    return ordered.map((q) => prepareQuestion(q, set.id, { shuffleChoices: settings.shuffleChoices }))
  })

  const filterLabel = filter.only ? FILTER_LABELS[filter.only] : filter.ids ? FILTER_LABELS.ids : null

  if (items.length === 0) {
    return (
      <EmptyState
        emoji={filter.only === 'wrong' ? '🌸' : '🌿'}
        title={filter.only === 'wrong' ? 'Помилок немає' : filter.only === 'new' ? 'Нових питань немає' : 'Немає питань'}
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
        {filter.only === 'wrong'
          ? 'Усі питання, де траплялися помилки, вже засвоєні.'
          : filter.only === 'new'
            ? 'Усі питання цього тесту вже траплялися.'
            : 'За цим фільтром нічого не знайшлося.'}
      </EmptyState>
    )
  }

  return (
    <InstantRun
      items={items}
      mode="practice"
      setId={set.id}
      title={set.title}
      badge={<span className="chip">{filterLabel ?? 'Тренування'}</span>}
      exitTo={routes.set(set.id)}
      showHintCount={settings.showHintCount}
    />
  )
}
