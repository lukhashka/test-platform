import type { AnswerLog, Attempt, CardState, Glossary, Mode, ProgressState, Subject, TestSet } from '../types'
import { cardStatus, isDue } from './srs'

// ─────────────────────────────────────────────────────────────
// Pure statistics over ProgressState + content.
// Days are local-timezone calendar days, keyed "YYYY-MM-DD".
// ─────────────────────────────────────────────────────────────

/** Anything with a `has` (Set, Map) — used to restrict stats to known item ids. */
export interface IdFilter {
  has(id: string): boolean
}

const pad = (n: number) => String(n).padStart(2, '0')

export function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Calendar-day arithmetic (DST-safe: keeps local midnight). */
export function addDays(ts: number, days: number): number {
  const d = new Date(ts)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

export function allAnswers(attempts: Attempt[]): AnswerLog[] {
  return attempts.flatMap((a) => a.answers)
}

// ── Totals ──────────────────────────────────────────────────

export interface Totals {
  answers: number
  correct: number
  /** 0..1, null when there are no answers yet. */
  accuracy: number | null
  timeSec: number
  attempts: number
}

export function totals(state: Pick<ProgressState, 'attempts'>): Totals {
  const answers = allAnswers(state.attempts)
  const correct = answers.filter((a) => a.correct).length
  return {
    answers: answers.length,
    correct,
    accuracy: answers.length ? correct / answers.length : null,
    timeSec: state.attempts.reduce((sum, a) => sum + Math.max(0, a.durationSec), 0),
    attempts: state.attempts.length,
  }
}

export function hasAnyProgress(state: Pick<ProgressState, 'attempts' | 'cards'>): boolean {
  return state.attempts.length > 0 || Object.keys(state.cards).length > 0
}

// ── Per-day activity ────────────────────────────────────────

export interface DayStat {
  day: string // "YYYY-MM-DD"
  date: number // local midnight, epoch ms
  total: number
  correct: number
}

export function answersByDay(attempts: Attempt[]): Map<string, DayStat> {
  const map = new Map<string, DayStat>()
  for (const a of allAnswers(attempts)) {
    const day = dayKey(a.at)
    const stat = map.get(day) ?? { day, date: startOfDay(a.at), total: 0, correct: 0 }
    stat.total += 1
    if (a.correct) stat.correct += 1
    map.set(day, stat)
  }
  return map
}

export function answersToday(attempts: Attempt[], now = Date.now()): number {
  return answersByDay(attempts).get(dayKey(now))?.total ?? 0
}

/** The last `days` calendar days (oldest first), including empty days. */
export function dailySeries(attempts: Attempt[], days: number, now = Date.now()): DayStat[] {
  const byDay = answersByDay(attempts)
  const today = startOfDay(now)
  const out: DayStat[] = []
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i)
    const day = dayKey(date)
    out.push(byDay.get(day) ?? { day, date, total: 0, correct: 0 })
  }
  return out
}

export interface DayAccuracy {
  day: string
  date: number
  total: number
  /** 0..1, null on days without answers. */
  accuracy: number | null
}

export function accuracySeries(attempts: Attempt[], days: number, now = Date.now()): DayAccuracy[] {
  return dailySeries(attempts, days, now).map(({ day, date, total, correct }) => ({
    day,
    date,
    total,
    accuracy: total ? correct / total : null,
  }))
}

/**
 * Consecutive days with at least one answer, ending today.
 * If today has no answers yet, the streak is still alive from yesterday.
 */
export function streak(attempts: Attempt[], now = Date.now()): number {
  const active = new Set(answersByDay(attempts).keys())
  let cursor = startOfDay(now)
  if (!active.has(dayKey(cursor))) cursor = addDays(cursor, -1)
  let count = 0
  while (active.has(dayKey(cursor))) {
    count += 1
    cursor = addDays(cursor, -1)
  }
  return count
}

// ── Attempts ────────────────────────────────────────────────

export function examHistory(attempts: Attempt[]): Attempt[] {
  return attempts.filter((a) => a.mode === 'exam').sort((a, b) => a.finishedAt - b.finishedAt)
}

export function recentAttempts(attempts: Attempt[], limit: number): Attempt[] {
  return [...attempts].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, limit)
}

/** Most recent attempt for a set/glossary, optionally restricted to some modes. */
export function lastAttemptFor(attempts: Attempt[], setId: string, modes?: Mode[]): Attempt | undefined {
  let best: Attempt | undefined
  for (const a of attempts) {
    if (a.setId !== setId || (modes && !modes.includes(a.mode))) continue
    if (!best || a.finishedAt > best.finishedAt) best = a
  }
  return best
}

/** Most recent attempt tied to a specific set or glossary (not a mixed review). */
export function lastStudied(attempts: Attempt[]): Attempt | undefined {
  let best: Attempt | undefined
  for (const a of attempts) if (a.setId && (!best || a.finishedAt > best.finishedAt)) best = a
  return best
}

// ── Mastery ─────────────────────────────────────────────────

export interface Mastery {
  new: number
  learning: number
  mastered: number
  total: number
}

export const EMPTY_MASTERY: Mastery = { new: 0, learning: 0, mastered: 0, total: 0 }

export function mastery(cards: Record<string, CardState>, itemIds: string[]): Mastery {
  const m = { ...EMPTY_MASTERY, total: itemIds.length }
  for (const id of itemIds) m[cardStatus(cards[id])] += 1
  return m
}

/** Share of mastered items, 0..1. */
export function masteryShare(m: Mastery): number {
  return m.total ? m.mastered / m.total : 0
}

export const setItemIds = (set: TestSet) => set.questions.map((q) => q.id)
export const glossaryItemIds = (g: Glossary, section?: string) =>
  g.terms.filter((t) => !section || t.section === section).map((t) => t.id)

export function subjectItemIds(subject: Subject, sets: TestSet[], glossaries: Glossary[]): string[] {
  return [
    ...sets.filter((s) => subject.setIds.includes(s.id)).flatMap(setItemIds),
    ...glossaries.filter((g) => subject.glossaryIds.includes(g.id)).flatMap((g) => glossaryItemIds(g)),
  ]
}

/** 0..1 share of fully correct answers for one item, null if never answered. */
export function itemAccuracy(card: CardState | undefined): number | null {
  return card && card.seen > 0 ? card.correct / card.seen : null
}

/** Items answered wrong at least once and not yet mastered ("Тільки помилки"). */
export function wrongItemIds(cards: Record<string, CardState>, itemIds: string[]): string[] {
  return itemIds.filter((id) => {
    const c = cards[id]
    return !!c && c.wrong > 0 && cardStatus(c) !== 'mastered'
  })
}

export function newItemIds(cards: Record<string, CardState>, itemIds: string[]): string[] {
  return itemIds.filter((id) => cardStatus(cards[id]) === 'new')
}

// ── Review ──────────────────────────────────────────────────

/** Cards due for review now; `only` restricts to known/selected items. */
export function dueCount(cards: Record<string, CardState>, now = Date.now(), only?: IdFilter): number {
  let n = 0
  for (const c of Object.values(cards)) if (isDue(c, now) && (!only || only.has(c.itemId))) n += 1
  return n
}

export interface HardItem {
  itemId: string
  setId: string
  seen: number
  wrong: number
  accuracy: number
}

/**
 * Items answered at least `minAttempts` times with at least one mistake,
 * lowest accuracy first (ties: more mistakes first).
 */
export function hardestItems(
  cards: Record<string, CardState>,
  { limit = 10, minAttempts = 2, only }: { limit?: number; minAttempts?: number; only?: IdFilter } = {},
): HardItem[] {
  return Object.values(cards)
    .filter((c) => c.seen >= minAttempts && c.wrong > 0 && (!only || only.has(c.itemId)))
    .map((c) => ({ itemId: c.itemId, setId: c.setId, seen: c.seen, wrong: c.wrong, accuracy: c.correct / c.seen }))
    .sort((a, b) => a.accuracy - b.accuracy || b.wrong - a.wrong || b.seen - a.seen)
    .slice(0, limit)
}
