import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AnswerLog, AttemptConfig, Mode } from '../../../types'
import { store } from '../../../lib/store'
import {
  checkTry,
  emptyAnswer,
  isAnswered,
  itemIdOf,
  requeue,
  selectOption,
  timeoutLog,
  toQueue,
  type Answer,
  type Grade,
  type QueueEntry,
  type SessionItem,
} from '../engine'
import { buzz } from '../haptics'
import { digitIndex, useAttemptSaver, useHotkeys } from '../hooks'
import type { SessionConfig } from '../session'
import { Feedback } from './Feedback'
import { ItemBody, promptOf } from './ItemBody'
import { Explanation, extrasOf } from './QuestionExtras'
import { QuestionShell } from './QuestionShell'
import { StarButton } from './StarButton'
import { Timer } from './Timer'
import '../quiz.css'

interface Props {
  items: SessionItem[] // non-empty
  mode: Mode
  setId: string | null
  title: string
  badge?: ReactNode
  /** Extra chips next to the title (e.g. «неперевірено»). */
  titleExtra?: ReactNode
  exitTo: string
  config: SessionConfig
  /** Stored on the attempt (the result page shows it as "Режим: …"). */
  attemptConfig?: AttemptConfig
}

/**
 * answer   — choosing; "Перевірити" (or "Відповісти" when feedback is at the end)
 * retry    — wrong; may change the answer and check again ('retry' mode)
 * hidden   — wrong; the correct answer waits for "Показати відповідь" ('on-demand')
 * revealed — verdict + correct answer; "Далі"
 */
type Phase = 'answer' | 'retry' | 'hidden' | 'revealed'

/**
 * One item at a time. Feedback after each answer (default) or only at
 * the end; optional retries, timers, auto-advance and re-asking mistakes
 * at the end. The first check of each item updates spaced repetition;
 * the end (or "Завершити") saves the attempt. Shared by practice,
 * review, the terms quiz and "Свій тест".
 */
export function InstantRun({ items, mode, setId, title, badge, titleExtra, exitTo, config, attemptConfig }: Props) {
  const [logs, setLogs] = useState<AnswerLog[]>([])
  const [pending, setPending] = useState<AnswerLog | null>(null) // first try while retrying
  const progressLogs = pending ? [...logs, pending] : logs
  const { startedAt, finish } = useAttemptSaver({ mode, setId, exitTo, progress: progressLogs, config: attemptConfig })
  const [queue, setQueue] = useState<QueueEntry[]>(() => toQueue(items))
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<Answer>(() => emptyAnswer(items[0]))
  const [phase, setPhase] = useState<Phase>('answer')
  const [shown, setShown] = useState<{ grade: Grade; tries: number } | null>(null)
  const [shownAt, setShownAt] = useState(startedAt)
  const instant = config.feedback === 'instant'

  const entry = queue[index]
  const item = entry.item
  const isLast = index === queue.length - 1
  const editable = phase === 'answer' || phase === 'retry'
  const { prompt, hint, small } = promptOf(item, config.showHintCount)
  const counted = logs.filter((l) => !l.repeat)
  const correctCount = counted.filter((l) => l.correct).length

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [index])

  /** Final log of the current item: keep it, maybe re-queue the item. */
  function commit(log: AnswerLog) {
    const nextLogs = [...logs, entry.repeat ? { ...log, repeat: true } : log]
    const nextQueue = requeue(queue, entry, log, config.repeatMistakes)
    setLogs(nextLogs)
    setQueue(nextQueue)
    setPending(null)
    return { nextLogs, nextQueue }
  }

  function goNext(nextLogs: AnswerLog[], nextQueue: QueueEntry[]) {
    if (index >= nextQueue.length - 1) return finish(nextLogs)
    setIndex(index + 1)
    setAnswer(emptyAnswer(nextQueue[index + 1].item))
    setPhase('answer')
    setShown(null)
    setShownAt(Date.now())
  }

  const next = () => goNext(logs, queue)

  function check() {
    if (!editable || !isAnswered(answer)) return
    const now = Date.now()
    const res = checkTry(item, answer, pending, {
      onWrong: instant ? config.onWrong : 'reveal',
      retries: config.retries,
      partialCredit: config.partialCredit,
      at: now,
      ms: now - shownAt,
    })
    if (res.first) store.recordAnswer(res.log.itemId, item.setId, res.log.correct, now)
    if (!instant) {
      buzz('tick', config.vibrate)
      const { nextLogs, nextQueue } = commit(res.log)
      return goNext(nextLogs, nextQueue)
    }
    buzz(res.grade.correct ? 'ok' : 'bad', config.vibrate)
    setShown({ grade: res.grade, tries: res.log.tries ?? 1 })
    if (!res.done) {
      setPending(res.log)
      setPhase('retry')
      return
    }
    commit(res.log)
    setPhase(!res.grade.correct && config.onWrong === 'on-demand' ? 'hidden' : 'revealed')
  }

  /** Stop retrying: the first try stays the result; show the answer. */
  function giveUp() {
    if (pending) commit(pending)
    setPhase('revealed')
  }

  function questionTimeout() {
    if (!editable) return
    const now = Date.now()
    buzz('bad', config.vibrate)
    const { nextLogs, nextQueue } = commit(pending ?? timeoutLog(item, now, now - shownAt))
    goNext(nextLogs, nextQueue)
  }

  const finishNow = () => finish(progressLogs)

  // auto-advance after a correct answer (never auto-finishes the session)
  const nextRef = useRef(next)
  useEffect(() => {
    nextRef.current = next
  })
  const autoMs = config.autoAdvanceMs
  const autoGo = instant && phase === 'revealed' && !!shown?.grade.correct && autoMs > 0 && !isLast
  useEffect(() => {
    if (!autoGo) return
    const t = window.setTimeout(() => nextRef.current(), autoMs)
    return () => window.clearTimeout(t)
  }, [autoGo, autoMs, index])

  useHotkeys((e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (editable) check()
      else next()
      return
    }
    const i = digitIndex(e)
    const picked = i >= 0 && editable ? selectOption(item, answer, i) : null
    if (picked) {
      e.preventDefault()
      setAnswer(picked)
    }
  })

  const triesLeft = config.retries - (pending?.tries ?? 1)
  const verdictNote = shown && shown.tries > 1 && shown.grade.correct ? `з ${shown.tries}-ї спроби` : undefined

  return (
    <div className="qz-page">
      <div className="qz-run-head">
        <div className="qz-run-title">
          <h1 className="qz-title">{title}</h1>
          {badge}
          {titleExtra}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={finishNow}>
          Завершити
        </button>
      </div>
      <QuestionShell
        itemKey={`${index}`}
        label={entry.repeat ? `Повтор · ${index + 1} з ${queue.length}` : `${index + 1} з ${queue.length}`}
        progress={(index + (editable ? 0 : 1)) / queue.length}
        aside={
          <>
            {config.minutes > 0 && (
              <Timer endsAt={startedAt + config.minutes * 60_000} onExpire={finishNow} hidden={!config.showTimer} />
            )}
            {config.questionSec > 0 && editable && (
              <Timer
                key={`q${index}`}
                endsAt={shownAt + config.questionSec * 1000}
                onExpire={questionTimeout}
                hidden={!config.showTimer}
                label="на питання"
                urgentSec={10}
              />
            )}
            {instant && counted.length > 0 && (
              <span className="qz-tally" aria-label={`Правильно ${correctCount} з ${counted.length}`}>
                <span className="chip chip-ok">✓ {correctCount}</span>
                <span className="chip chip-bad">✕ {counted.length - correctCount}</span>
              </span>
            )}
            <StarButton itemId={itemIdOf(item)} setId={item.setId} compact />
          </>
        }
        prompt={prompt}
        hint={hint}
        promptSmall={small}
        extras={extrasOf(item)}
        after={instant && phase === 'revealed' ? <Explanation question={extrasOf(item)} /> : undefined}
        footer={
          <>
            {phase === 'retry' && (
              <p className="qz-feedback is-bad" role="status">
                <span className="qz-feedback-icon" aria-hidden="true">
                  ✕
                </span>
                Неправильно — спробуй ще раз
                {triesLeft === 1 ? ' · остання спроба' : triesLeft > 1 ? ` · ще ${triesLeft} спроби` : ''}
              </p>
            )}
            {(phase === 'hidden' || phase === 'revealed') && shown && (
              <Feedback grade={shown.grade} kind={item.type} note={verdictNote} />
            )}
            {phase === 'answer' && (
              <button type="button" className="btn btn-primary btn-block" onClick={check} disabled={!isAnswered(answer)}>
                {instant ? 'Перевірити' : isLast ? 'Відповісти й завершити' : 'Відповісти'} <kbd className="qz-kbd">Enter</kbd>
              </button>
            )}
            {phase === 'retry' && (
              <div className="qz-actions-pair">
                <button type="button" className="btn" onClick={giveUp}>
                  Показати відповідь
                </button>
                <button type="button" className="btn btn-primary" onClick={check} disabled={!isAnswered(answer)}>
                  Перевірити <kbd className="qz-kbd">Enter</kbd>
                </button>
              </div>
            )}
            {phase === 'hidden' && (
              <div className="qz-actions-pair">
                <button type="button" className="btn" onClick={() => setPhase('revealed')}>
                  Показати відповідь
                </button>
                <button type="button" className="btn btn-primary" onClick={next}>
                  {isLast ? 'Результат' : 'Далі'} <kbd className="qz-kbd">Enter</kbd>
                </button>
              </div>
            )}
            {phase === 'revealed' && (
              <button type="button" className="btn btn-primary btn-block" onClick={next}>
                {isLast ? 'Показати результат' : 'Далі'} <kbd className="qz-kbd">Enter</kbd>
              </button>
            )}
          </>
        }
      >
        <ItemBody
          item={item}
          answer={answer}
          revealed={phase === 'revealed'}
          onChange={editable ? setAnswer : undefined}
          onSubmit={editable ? check : undefined}
        />
      </QuestionShell>
    </div>
  )
}
