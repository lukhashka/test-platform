import { useEffect, useRef, useState } from 'react'
import type { AnswerLog, TestSet } from '../../../types'
import { store } from '../../../lib/store'
import { emptyAnswer, isAnswered, itemIdOf, selectOption, toAnswerLog, type Answer, type SessionItem } from '../engine'
import { plural } from '../format'
import { digitIndex, useAttemptSaver, useHotkeys, useLeaveWarning } from '../hooks'
import { BottomSheet } from './BottomSheet'
import { ExamGrid } from './ExamGrid'
import { ItemBody, promptOf } from './ItemBody'
import { QuestionShell } from './QuestionShell'
import { Timer } from './Timer'
import '../quiz.css'
import { routes } from '../../../lib/routes'

interface Props {
  set: TestSet
  items: SessionItem[] // non-empty
  minutes: number
  showHintCount: boolean
}

/** Timed exam: no feedback, free navigation, flags, auto-submit at 0:00. */
export function ExamRun({ set, items, minutes, showHintCount }: Props) {
  const { startedAt, finish } = useAttemptSaver({ mode: 'exam', setId: set.id, exitTo: routes.set(set.id) })
  const [answers, setAnswers] = useState<Answer[]>(() => items.map(emptyAnswer))
  const [flags, setFlags] = useState<ReadonlySet<number>>(() => new Set())
  const [index, setIndex] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const spentMs = useRef<number[]>(items.map(() => 0))
  const visitedAt = useRef(startedAt)
  const submitted = useRef(false)
  useLeaveWarning(true)

  const item = items[index]
  const answer = answers[index]
  const answeredFlags = answers.map(isAnswered)
  const unanswered = answeredFlags.filter((a) => !a).length
  const flagged = flags.has(index)
  const isLast = index === items.length - 1
  const { prompt, hint } = promptOf(item, showHintCount)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [index])

  function trackTime() {
    const now = Date.now()
    spentMs.current[index] += now - visitedAt.current
    visitedAt.current = now
  }

  function go(i: number) {
    if (i < 0 || i >= items.length || i === index) return
    trackTime()
    setIndex(i)
  }

  function setAnswer(a: Answer) {
    setAnswers(answers.map((prev, i) => (i === index ? a : prev)))
  }

  function toggleFlag() {
    const next = new Set(flags)
    if (flagged) next.delete(index)
    else next.add(index)
    setFlags(next)
  }

  function submit() {
    if (submitted.current) return
    submitted.current = true
    trackTime()
    const now = Date.now()
    const logs: AnswerLog[] = items.map((it, i) => {
      if (!isAnswered(answers[i])) return { itemId: itemIdOf(it), correct: false, score: 0, at: now, picked: [] }
      const log = toAnswerLog(it, answers[i], now, spentMs.current[i])
      store.recordAnswer(log.itemId, it.setId, log.correct, now)
      return log
    })
    finish(logs, items.length)
  }

  function requestSubmit() {
    if (unanswered > 0) setConfirming(true)
    else submit()
  }

  useHotkeys((e) => {
    if (e.key === 'Enter' || e.key === 'ArrowRight') go(index + 1)
    else if (e.key === 'ArrowLeft') go(index - 1)
    else {
      const picked = selectOption(item, answer, digitIndex(e))
      if (!picked) return
      setAnswer(picked)
    }
    e.preventDefault()
  })

  return (
    <div className="qz-page">
      <div className="qz-run-head">
        <div className="qz-run-title">
          <h1 className="qz-title">{set.title}</h1>
          <span className="chip">Іспит</span>
        </div>
      </div>
      <QuestionShell
        itemKey={`${index}`}
        label={`${index + 1} з ${items.length}`}
        progress={(items.length - unanswered) / items.length}
        aside={
          <>
            <Timer endsAt={startedAt + minutes * 60_000} onExpire={submit} />
            <button
              type="button"
              className={`btn btn-sm ${flagged ? 'btn-soft' : 'btn-ghost'}`}
              aria-pressed={flagged}
              onClick={toggleFlag}
            >
              ⚑ {flagged ? 'Позначено' : 'Позначити'}
            </button>
          </>
        }
        prompt={prompt}
        hint={hint}
        footer={
          <div className="qz-actions-pair">
            <button type="button" className="btn" onClick={() => go(index - 1)} disabled={index === 0}>
              ← Назад
            </button>
            {isLast ? (
              <button type="button" className="btn btn-primary" onClick={requestSubmit}>
                Здати тест
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => go(index + 1)}>
                Далі →
              </button>
            )}
          </div>
        }
      >
        <ItemBody item={item} answer={answer} revealed={false} onChange={setAnswer} />
      </QuestionShell>

      <ExamGrid current={index} answered={answeredFlags} flagged={flags} onGo={go} onSubmit={requestSubmit} />

      <BottomSheet
        open={confirming}
        title="Здати тест?"
        onClose={() => setConfirming(false)}
        footer={
          <div className="qz-actions-pair">
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              Повернутися
            </button>
            <button type="button" className="btn btn-primary" onClick={submit}>
              Здати
            </button>
          </div>
        }
      >
        <p>
          Без відповіді: <strong>{unanswered}</strong> {plural(unanswered, ['питання', 'питання', 'питань'])}. Вони
          отримають 0 балів.
        </p>
        {flags.size > 0 && <p className="muted">Позначених для перевірки: {flags.size}.</p>}
      </BottomSheet>
    </div>
  )
}
