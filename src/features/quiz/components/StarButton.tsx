import type { MouseEvent } from 'react'
import { store, useProgress } from '../../../lib/store'
import '../quiz.css'

interface Props {
  itemId: string
  setId: string // TestSet.id / Glossary.id the item belongs to
  /** Compact: icon only (lists); otherwise icon + short label. */
  compact?: boolean
}

/** ⭐ toggle: mark a question/term as difficult or important (synced with progress). */
export function StarButton({ itemId, setId, compact }: Props) {
  const starred = !!useProgress().cards[itemId]?.starred
  const onClick = (e: MouseEvent) => {
    // inside <summary>: don't open/close the details
    e.preventDefault()
    e.stopPropagation()
    store.toggleStar(itemId, setId)
  }
  return (
    <button
      type="button"
      className={`btn btn-sm qz-star${starred ? ' is-on' : ' btn-ghost'}`}
      aria-pressed={starred}
      aria-label={starred ? 'Зняти позначку ⭐' : 'Позначити ⭐ як складне'}
      title={starred ? 'Зняти позначку' : 'Позначити як складне / важливе'}
      onClick={onClick}
    >
      <span aria-hidden="true">{starred ? '★' : '☆'}</span>
      {!compact && <span className="qz-star-label">{starred ? 'Складне' : 'Позначити'}</span>}
    </button>
  )
}
