import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { GapQuestion } from '../../../types'
import { gradeGap, isNumericGap } from '../engine'
import '../quiz.css'

interface Props {
  question: GapQuestion
  text: string
  revealed: boolean
  onChange?: (text: string) => void // omit for read-only
  /** Enter in the field: "Перевірити" in practice, "Далі" in an exam. */
  onSubmit?: () => void
}

/** Mouse + keyboard device; on phones focusing would pop the keyboard over the question. */
const finePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/**
 * Fill-in-the-blank: the sentence with a text field where the gap is.
 * The field grows with its text and wraps to its own line when long.
 * Read-only (checked, result page): the typed text in place, green or
 * red; a wrong one is struck through and followed by the right answer.
 */
export function GapQuestionView({ question, text, revealed, onChange, onSubmit }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const numeric = isNumericGap(question)
  const editable = !!onChange && !revealed

  useEffect(() => {
    // once per question (the view remounts per question); ref.current is null when read-only
    if (finePointer()) ref.current?.focus({ preventScroll: true })
  }, [])

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (!text.trim()) return
    const input = e.currentTarget
    if (finePointer()) {
      onSubmit?.()
      input.select() // still here after a wrong try (retry mode): type over it
    } else {
      input.blur() // phone: close the keyboard so the verdict and buttons are visible
      onSubmit?.()
    }
  }

  /** Phones: once the keyboard is up, keep the field in the middle of what is still visible. */
  function onFocus() {
    if (finePointer()) return
    const el = ref.current
    const vv = window.visualViewport
    const center = () => el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (vv) {
      const once = () => {
        vv.removeEventListener('resize', once)
        window.clearTimeout(t)
        center()
      }
      const t = window.setTimeout(once, 400)
      vv.addEventListener('resize', once)
    } else window.setTimeout(center, 300)
  }

  const g = editable ? null : gradeGap(question, text)
  const typed = text.trim()

  let gap
  if (editable) {
    // the wrapper's hidden copy of the text sizes the field (grows with what is typed)
    gap = (
      <span className="qz-gap-field" data-value={text || '…'}>
        <input
          ref={ref}
          className="qz-gap-input"
          type="text"
          name="gap-answer"
          value={text}
          onChange={(e) => onChange?.(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          placeholder="…"
          aria-label={numeric ? 'Пропущений номер' : 'Пропущене слово'}
          inputMode={numeric ? 'numeric' : 'text'}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          size={1} /* no intrinsic ~20ch width: the wrapper sizes it */
        />
      </span>
    )
  } else if (g?.correct) {
    gap = <span className="qz-gap-fill is-ok">{typed}</span>
  } else {
    // wrong / unanswered (the status chip says so); before the reveal (answer on demand) only "wrong" is shown
    gap = (
      <>
        {typed ? (
          <span className="qz-gap-fill is-bad">
            <s>{typed}</s>
          </span>
        ) : (
          !revealed && <span className="qz-gap-fill is-empty">…</span>
        )}
        {revealed && <span className="qz-gap-fill is-answer">{question.answers[0]}</span>}
      </>
    )
  }

  return (
    <div className="qz-gap">
      <p className="qz-gap-sentence">
        {question.before && <>{question.before} </>}
        {gap}
        {question.after && (/^[.,;:!?»)]/.test(question.after) ? question.after : <> {question.after}</>)}
      </p>
      {revealed && g && !g.correct && (
        <div className="qz-match-fix">
          <span className="qz-match-fix-label">Правильно:</span> {question.answers[0]}
          {question.answers.length > 1 && (
            <span className="muted small"> · також приймається: {question.answers.slice(1).join(', ')}</span>
          )}
        </div>
      )}
    </div>
  )
}
