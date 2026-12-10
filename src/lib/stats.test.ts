import { describe, expect, it } from 'vitest'
import type { AnswerLog, Attempt, CardState, Mode } from '../types'
import {
  accuracySeries,
  addDays,
  answersByDay,
  answersToday,
  dailySeries,
  dayKey,
  dueCount,
  examHistory,
  hardestItems,
  lastAttemptFor,
  lastStudied,
  mastery,
  masteryShare,
  newItemIds,
  streak,
  totals,
  wrongItemIds,
} from './stats'

// Local-time timestamps so the tests pass in any timezone.
const at = (day: number, hour = 12, month = 11, year = 2026) => new Date(year, month, day, hour).getTime()
const NOW = at(10, 15) // 10 Dec 2026, 15:00 local

let seq = 0
function attempt(answers: AnswerLog[], extra: Partial<Attempt> = {}): Attempt {
  const startedAt = answers[0]?.at ?? NOW
  const correct = answers.filter((a) => a.correct).length
  return {
    id: `a${++seq}`,
    mode: 'practice' as Mode,
    setId: 'set-1',
    startedAt,
    finishedAt: answers.at(-1)?.at ?? startedAt,
    total: answers.length,
    correct,
    score: answers.length ? correct / answers.length : 0,
    durationSec: 60,
    answers,
    ...extra,
  }
}
const ans = (ts: number, correct = true, itemId = 'q1'): AnswerLog => ({ itemId, correct, score: correct ? 1 : 0, at: ts })

function card(itemId: string, patch: Partial<CardState> = {}): CardState {
  return { itemId, setId: 'set-1', box: 1, due: NOW + 1, seen: 1, correct: 1, wrong: 0, lastAt: NOW, updatedAt: NOW, ...patch }
}

describe('day helpers', () => {
  it('formats local day keys and steps calendar days', () => {
    expect(dayKey(at(1, 0))).toBe('2026-12-01')
    expect(dayKey(at(31, 23))).toBe('2026-12-31')
    expect(dayKey(addDays(at(31, 0), 1))).toBe('2027-01-01')
    expect(dayKey(addDays(at(1, 0, 2), -1))).toBe('2026-02-28')
  })
})

describe('totals', () => {
  it('is empty without attempts', () => {
    expect(totals({ attempts: [] })).toEqual({ answers: 0, correct: 0, accuracy: null, timeSec: 0, attempts: 0 })
  })

  it('sums answers, accuracy and time', () => {
    const t = totals({
      attempts: [attempt([ans(at(9)), ans(at(9), false)]), attempt([ans(at(10)), ans(at(10))], { durationSec: 90 })],
    })
    expect(t).toEqual({ answers: 4, correct: 3, accuracy: 0.75, timeSec: 150, attempts: 2 })
  })
})

describe('per-day activity', () => {
  const attempts = [attempt([ans(at(8, 9)), ans(at(8, 23), false)]), attempt([ans(at(10, 1)), ans(at(10, 14))])]

  it('groups answers by local day', () => {
    const byDay = answersByDay(attempts)
    expect(byDay.get('2026-12-08')).toMatchObject({ total: 2, correct: 1 })
    expect(byDay.get('2026-12-10')).toMatchObject({ total: 2, correct: 2 })
    expect(byDay.has('2026-12-09')).toBe(false)
    expect(answersToday(attempts, NOW)).toBe(2)
    expect(answersToday(attempts, at(11))).toBe(0)
  })

  it('builds a gap-filled series ending today', () => {
    const series = dailySeries(attempts, 3, NOW)
    expect(series.map((d) => [d.day, d.total])).toEqual([
      ['2026-12-08', 2],
      ['2026-12-09', 0],
      ['2026-12-10', 2],
    ])
    expect(accuracySeries(attempts, 3, NOW).map((d) => d.accuracy)).toEqual([0.5, null, 1])
  })
})

describe('streak', () => {
  const days = (...ds: number[]) => [attempt(ds.map((d) => ans(at(d))))]

  it('is 0 without activity', () => {
    expect(streak([], NOW)).toBe(0)
  })

  it('counts consecutive days including today', () => {
    expect(streak(days(8, 9, 10), NOW)).toBe(3)
  })

  it('stays alive from yesterday when today is still empty', () => {
    expect(streak(days(7, 8, 9), NOW)).toBe(3)
  })

  it('breaks on a missed day', () => {
    expect(streak(days(5, 6, 8), NOW)).toBe(0)
    expect(streak(days(5, 7, 8, 9, 10), NOW)).toBe(4)
  })

  it('crosses month boundaries', () => {
    const attempts = [attempt([ans(at(30, 12, 10)), ans(at(1, 12, 11)), ans(at(2, 12, 11))])]
    expect(streak(attempts, at(2, 20, 11))).toBe(3)
  })
})

describe('attempt history', () => {
  const exam1 = attempt([ans(at(5))], { mode: 'exam', finishedAt: at(5) })
  const exam2 = attempt([ans(at(3))], { mode: 'exam', finishedAt: at(3) })
  const review = attempt([ans(at(9))], { mode: 'review', setId: null, finishedAt: at(9) })
  const flash = attempt([ans(at(7))], { mode: 'flashcards', setId: 'gl-1', finishedAt: at(7) })

  it('sorts exams chronologically', () => {
    expect(examHistory([exam1, review, exam2]).map((a) => a.id)).toEqual([exam2.id, exam1.id])
  })

  it('finds the last attempt for a set and the last studied set', () => {
    expect(lastAttemptFor([exam1, exam2, flash], 'set-1')?.id).toBe(exam1.id)
    expect(lastAttemptFor([exam1, flash], 'set-1', ['practice'])).toBeUndefined()
    expect(lastStudied([exam1, review, flash])?.id).toBe(flash.id) // mixed review is skipped
    expect(lastStudied([review])).toBeUndefined()
  })
})

describe('mastery', () => {
  const cards = {
    q1: card('q1', { box: 4 }),
    q2: card('q2', { box: 2, wrong: 1, seen: 3 }),
    q3: card('q3', { box: 5, wrong: 2, seen: 6 }),
    q4: card('q4', { seen: 0 }),
  }
  const ids = ['q1', 'q2', 'q3', 'q4', 'q5']

  it('counts new / learning / mastered with cardStatus', () => {
    const m = mastery(cards, ids)
    expect(m).toEqual({ new: 2, learning: 1, mastered: 2, total: 5 })
    expect(masteryShare(m)).toBeCloseTo(0.4)
    expect(masteryShare(mastery(cards, []))).toBe(0)
  })

  it('selects wrong (not yet mastered) and new items', () => {
    expect(wrongItemIds(cards, ids)).toEqual(['q2'])
    expect(newItemIds(cards, ids)).toEqual(['q4', 'q5'])
  })
})

describe('review and hardest items', () => {
  const cards = {
    a: card('a', { due: NOW - 1 }),
    b: card('b', { due: NOW + 1000 }),
    c: card('c', { due: NOW - 5, setId: 'gl-1' }),
    d: card('d', { due: NOW - 5, seen: 0 }), // never answered: not due
  }

  it('counts due cards, optionally filtered', () => {
    expect(dueCount(cards, NOW)).toBe(2)
    expect(dueCount(cards, NOW, new Set(['a', 'b']))).toBe(1)
  })

  it('ranks hardest items by accuracy, then mistakes', () => {
    const hard = {
      once: card('once', { seen: 1, correct: 0, wrong: 1 }), // below min attempts
      perfect: card('perfect', { seen: 5, correct: 5, wrong: 0 }),
      half: card('half', { seen: 4, correct: 2, wrong: 2 }),
      worst: card('worst', { seen: 3, correct: 0, wrong: 3 }),
      halfMore: card('halfMore', { seen: 6, correct: 3, wrong: 3 }),
    }
    expect(hardestItems(hard).map((h) => h.itemId)).toEqual(['worst', 'halfMore', 'half'])
    expect(hardestItems(hard, { limit: 1 })[0]).toMatchObject({ itemId: 'worst', accuracy: 0 })
    expect(hardestItems(hard, { only: new Set(['half']) }).map((h) => h.itemId)).toEqual(['half'])
  })
})
