import type { CardState } from '../types'

// Leitner system: a correct answer moves the card one box up,
// a wrong answer drops it to box 1. Higher box = longer interval.
const MIN = 60_000
const DAY = 24 * 60 * MIN
export const BOX_INTERVALS = [0, 10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY]
export const MAX_BOX = BOX_INTERVALS.length - 1
export const MASTERED_BOX = 4

export function newCard(itemId: string, setId: string, now = Date.now()): CardState {
  return { itemId, setId, box: 0, due: now, seen: 0, correct: 0, wrong: 0, lastAt: 0, updatedAt: now }
}

/** Apply one answer to a card. `correct` = fully correct answer. */
export function applyAnswer(card: CardState, correct: boolean, now = Date.now()): CardState {
  const box = correct ? Math.min(card.box + 1, MAX_BOX) : 1
  return {
    ...card,
    box,
    due: now + BOX_INTERVALS[box],
    seen: card.seen + 1,
    correct: card.correct + (correct ? 1 : 0),
    wrong: card.wrong + (correct ? 0 : 1),
    lastAt: now,
    updatedAt: now,
  }
}

export type CardStatus = 'new' | 'learning' | 'mastered'

export function cardStatus(card: CardState | undefined): CardStatus {
  if (!card || card.seen === 0) return 'new'
  return card.box >= MASTERED_BOX ? 'mastered' : 'learning'
}

export function isDue(card: CardState | undefined, now = Date.now()): boolean {
  return !!card && card.seen > 0 && card.due <= now
}

/** Merge two versions of the same card: the most recently updated wins. */
export function mergeCard(a: CardState | undefined, b: CardState | undefined): CardState | undefined {
  if (!a) return b
  if (!b) return a
  return b.updatedAt > a.updatedAt ? b : a
}
