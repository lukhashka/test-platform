import type { ReactNode } from 'react'
import '../quiz.css'

/** idle/selected before checking; ok/bad/missed/dim after. */
export type OptionState = 'idle' | 'selected' | 'ok' | 'bad' | 'missed' | 'dim'

interface Props {
  index: number
  state: OptionState
  role: 'checkbox' | 'radio'
  checked: boolean
  onSelect?: () => void
  /** Overrides the default verdict note under the text. */
  note?: string
  children: ReactNode
}

const NOTES: Partial<Record<OptionState, string>> = {
  ok: 'правильно',
  bad: 'помилка',
  missed: 'пропущена правильна',
}

const MARKS: Partial<Record<OptionState, string>> = { ok: '✓', bad: '✕', missed: '✓', selected: '✓' }

/** One answer option: large tap target, checkbox/radio semantics. */
export function Option({ index, state, role, checked, onSelect, note = NOTES[state], children }: Props) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      aria-disabled={!onSelect}
      data-qz-option
      className={`qz-opt qz-opt--${role} is-${state}`}
      onClick={onSelect}
      tabIndex={onSelect ? 0 : -1}
    >
      <span className="qz-opt-mark" aria-hidden="true">
        {MARKS[state] ?? ''}
      </span>
      <span className="qz-opt-text">
        {children}
        {note && <span className="qz-opt-note">{note}</span>}
      </span>
      {onSelect && index < 9 && (
        <kbd className="qz-opt-key" aria-hidden="true">
          {index + 1}
        </kbd>
      )}
    </button>
  )
}
