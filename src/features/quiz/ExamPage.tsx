import { useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import type { TestSet } from '../../types'
import { getSet } from '../../content'
import { useSettings } from '../../lib/store'
import { pickExamQuestions, prepareQuestion, type SessionItem } from './engine'
import { EmptyState, MissingContent } from './components/EmptyState'
import { ExamRun } from './components/ExamRun'
import { ExamSetup } from './components/ExamSetup'
import './quiz.css'

export function ExamPage() {
  const { setId = '' } = useParams()
  const location = useLocation()
  const set = getSet(setId)
  if (!set) return <MissingContent title="Тест не знайдено" />
  if (set.questions.length === 0) return <EmptyState emoji="📭" title="У цьому тесті ще немає питань" />
  return <Exam key={location.key} set={set} />
}

function Exam({ set }: { set: TestSet }) {
  const settings = useSettings()
  const [run, setRun] = useState<{ items: SessionItem[]; minutes: number } | null>(null)

  function start(count: number, minutes: number) {
    const picked = pickExamQuestions(set.questions, count)
    // without question shuffling keep the source order (still a random subset)
    const ordered = settings.shuffleQuestions ? picked : set.questions.filter((q) => picked.includes(q))
    const items = ordered.map((q) => prepareQuestion(q, set.id, { shuffleChoices: settings.shuffleChoices }))
    setRun({ items, minutes })
  }

  if (!run) return <ExamSetup set={set} onStart={start} />
  return <ExamRun set={set} items={run.items} minutes={run.minutes} showHintCount={settings.showHintCount} />
}
