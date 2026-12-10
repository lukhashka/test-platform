import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AnswerLog, Mode } from '../../../types'
import { store } from '../../../lib/store'
import {
  emptyAnswer,
  grade,
  isAnswered,
  selectOption,
  toAnswerLog,
  type Answer,
  type SessionItem,
} from '../engine'
import { digitIndex, useAttemptSaver, useHotkeys } from '../hooks'
import { Feedback } from './Feedback'
import { ItemBody, promptOf } from './ItemBody'
import { QuestionShell } from './QuestionShell'
import '../quiz.css'

interface Props {
  items: SessionItem[] // non-empty
  mode: Mode
  setId: string | null
  title: string
  badge?: ReactNode
  exitTo: string
  showHintCount: boolean
}

/**
 * One item at a time with instant feedback: "Перевірити" → verdict →
 * "Далі". Each check updates spaced repetition; the end (or "Завершити")
 * saves the attempt. Shared by practice, review and the terms quiz.
 */
export function InstantRun({ items, mode, setId, title, badge, exitTo, showHintCount }: Props) {
  const [logs, setLogs] = useState<AnswerLog[]>([])
  const { startedAt, finish } = useAttemptSaver({ mode, setId, exitTo, progress: logs })
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<Answer>(() => emptyAnswer(items[0]))
  const [revealed, setRevealed] = useState(false)
  const shownAt = useRef(startedAt)

  const item = items[index]
  const isLast = index === items.length - 1
  const { prompt, hint } = promptOf(item, showHintCount)
  const correctCount = logs.filter((l) => l.correct).length

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [index])

  function check() {
    if (revealed || !isAnswered(answer)) return
    const now = Date.now()
    const log = toAnswerLog(item, answer, now, now - shownAt.current)
    store.recordAnswer(log.itemId, item.setId, log.correct, now)
    setLogs([...logs, log])
    setRevealed(true)
  }

  function next() {
    if (isLast) return finish(logs)
    setIndex(index + 1)
    setAnswer(emptyAnswer(items[index + 1]))
    setRevealed(false)
    shownAt.current = Date.now()
  }

  useHotkeys((e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (revealed) next()
      else check()
      return
    }
    const i = digitIndex(e)
    const picked = i >= 0 && !revealed ? selectOption(item, answer, i) : null
    if (picked) {
      e.preventDefault()
      setAnswer(picked)
    }
  })

  return (
    <div className="qz-page">
      <div className="qz-run-head">
        <div className="qz-run-title">
          <h1 className="qz-title">{title}</h1>
          {badge}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => finish(logs)}>
          Завершити
        </button>
      </div>
      <QuestionShell
        itemKey={`${index}`}
        label={`${index + 1} з ${items.length}`}
        progress={(index + (revealed ? 1 : 0)) / items.length}
        aside={
          logs.length > 0 && (
            <span className="qz-tally" aria-label={`Правильно ${correctCount} з ${logs.length}`}>
              <span className="chip chip-ok">✓ {correctCount}</span>
              <span className="chip chip-bad">✕ {logs.length - correctCount}</span>
            </span>
          )
        }
        prompt={prompt}
        hint={hint}
        footer={
          <>
            {revealed && <Feedback grade={grade(item, answer)} kind={item.type} />}
            {revealed ? (
              <button type="button" className="btn btn-primary btn-block" onClick={next}>
                {isLast ? 'Показати результат' : 'Далі'} <kbd className="qz-kbd">Enter</kbd>
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-block" onClick={check} disabled={!isAnswered(answer)}>
                Перевірити <kbd className="qz-kbd">Enter</kbd>
              </button>
            )}
          </>
        }
      >
        <ItemBody item={item} answer={answer} revealed={revealed} onChange={revealed ? undefined : setAnswer} />
      </QuestionShell>
    </div>
  )
}
