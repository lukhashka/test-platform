import { useState } from 'react'
import type { MatchQuestion } from '../../../types'
import type { RightOption } from '../engine'
import { plural } from '../format'
import { digitIndex, useHotkeys } from '../hooks'
import { BottomSheet } from './BottomSheet'
import { Option } from './Option'
import '../quiz.css'

interface Props {
  question: MatchQuestion
  rightOptions: RightOption[] // display order
  links: Readonly<Record<string, string>> // pairId -> option key
  revealed: boolean
  onChange?: (links: Record<string, string>) => void // omit for read-only
}

const LETTERS = 'АБВГДЕЄЖЗИІКЛМНОПРСТУФХ'

/**
 * Matching built for phones: left items are a list of cards; each has a
 * slot that shows the chosen definition in full. Tapping the slot opens a
 * bottom sheet with every definition (full text), the current one checked
 * and ones used elsewhere labelled. Choosing a used one moves it here.
 * Desktop: 1–9 opens item N, then 1–9 picks a definition.
 */
export function MatchQuestionView({ question, rightOptions, links, revealed, onChange }: Props) {
  const [activePair, setActivePair] = useState<string | null>(null)
  const editable = !!onChange && !revealed
  const letterOf = (key: string) => LETTERS[rightOptions.findIndex((o) => o.key === key)] ?? '•'
  const leftNumberOf = (pairId: string) => question.pairs.findIndex((p) => p.id === pairId) + 1

  useHotkeys((e) => {
    const i = digitIndex(e)
    if (i >= 0 && i < question.pairs.length) {
      e.preventDefault()
      setActivePair(question.pairs[i].id)
    }
  }, editable && activePair === null)

  /** How many items may share an option: >1 when several pairs have the same right text ("1966 р."). */
  const capacityOf = (key: string) => {
    const text = rightOptions.find((o) => o.key === key)?.text
    return Math.max(1, question.pairs.filter((p) => p.right === text).length)
  }
  /** Other items holding `key` (in pair order), excluding `pairId`. */
  const holdersOf = (key: string, pairId: string) =>
    question.pairs.map((p) => p.id).filter((p) => p !== pairId && links[p] === key)

  function choose(pairId: string, key: string | null) {
    if (!onChange) return
    // Free the option only when it is already used as many times as it may be.
    const holders = key === null ? [] : holdersOf(key, pairId)
    const evict = new Set(holders.slice(0, Math.max(0, holders.length - capacityOf(key ?? '') + 1)))
    const next: Record<string, string> = {}
    for (const [p, k] of Object.entries(links)) if (p !== pairId && !evict.has(p)) next[p] = k
    if (key !== null) next[pairId] = key
    onChange(next)
    setActivePair(null)
  }

  const active = question.pairs.find((p) => p.id === activePair)

  return (
    <>
      {question.distractors.length > 0 && !revealed && (
        <p className="qz-hint-line muted small">
          Визначень більше, ніж пунктів: {question.distractors.length}{' '}
          {plural(question.distractors.length, ['зайве', 'зайві', 'зайвих'])}
        </p>
      )}
      <ol className="qz-match">
        {question.pairs.map((pair, i) => {
          const chosen = rightOptions.find((o) => o.key === links[pair.id])
          const ok = chosen?.text === pair.right
          const state = revealed ? (ok ? 'ok' : 'bad') : chosen ? 'filled' : 'empty'
          const slot = chosen ? (
            <>
              <span className="qz-letter">{letterOf(chosen.key)}</span>
              <span>{chosen.text}</span>
            </>
          ) : (
            <span className="qz-match-placeholder">{editable ? 'Обрати визначення…' : 'Без відповіді'}</span>
          )
          return (
            <li key={pair.id} className={`qz-match-row is-${state}`}>
              <div className="qz-match-left">
                <span className="qz-match-num" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{pair.left}</span>
              </div>
              {editable ? (
                <button
                  type="button"
                  className="qz-match-slot"
                  data-qz-option
                  aria-haspopup="dialog"
                  onClick={() => setActivePair(pair.id)}
                >
                  {slot}
                  <span className="qz-match-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ) : (
                <div className="qz-match-slot">{slot}</div>
              )}
              {revealed && !ok && (
                <div className="qz-match-fix">
                  <span className="qz-match-fix-label">Правильно:</span> {pair.right}
                </div>
              )}
            </li>
          )
        })}
      </ol>

      {editable && (
        <BottomSheet
          open={!!active}
          onClose={() => setActivePair(null)}
          title={
            active && (
              <>
                <span className="muted small">Пункт {leftNumberOf(active.id)} · обери визначення</span>
                <span className="qz-sheet-left">{active.left}</span>
              </>
            )
          }
          onKey={(e) => {
            const i = digitIndex(e)
            if (active && i >= 0 && i < rightOptions.length) choose(active.id, rightOptions[i].key)
          }}
          footer={
            active &&
            links[active.id] && (
              <button type="button" className="btn btn-ghost btn-block" onClick={() => choose(active.id, null)}>
                Прибрати вибір
              </button>
            )
          }
        >
          <div className="qz-opts" role="radiogroup" aria-label="Визначення">
            {active &&
              rightOptions.map((o, i) => {
                const holders = holdersOf(o.key, active.id)
                // Still free while fewer items hold it than may share it.
                const usedBy = holders.length >= capacityOf(o.key) ? holders[0] : undefined
                const checked = links[active.id] === o.key
                return (
                  <Option
                    key={o.key}
                    index={i}
                    role="radio"
                    checked={checked}
                    state={checked ? 'selected' : usedBy ? 'dim' : 'idle'}
                    note={usedBy ? `зараз обрано для пункту ${leftNumberOf(usedBy)}` : undefined}
                    onSelect={() => choose(active.id, o.key)}
                  >
                    <span className="qz-letter">{LETTERS[i] ?? '•'}</span>
                    {o.text}
                  </Option>
                )
              })}
          </div>
        </BottomSheet>
      )}
    </>
  )
}
