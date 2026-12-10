import { describe, expect, it } from 'vitest'
import { emptyState } from '../../lib/store'
import { backupFileName, parseBackup } from './backup'

const card = { itemId: 'q1', setId: 's', box: 2, due: 1, seen: 2, correct: 1, wrong: 1, lastAt: 1, updatedAt: 1 }
const attempt = {
  id: 'a1',
  mode: 'practice',
  setId: 's',
  startedAt: 1,
  finishedAt: 2,
  total: 1,
  correct: 1,
  score: 1,
  durationSec: 5,
  answers: [{ itemId: 'q1', correct: true, score: 1, at: 2 }],
}

describe('parseBackup', () => {
  it('rejects non-JSON and foreign JSON', () => {
    expect(parseBackup('nope').ok).toBe(false)
    expect(parseBackup('{"hello":1}').ok).toBe(false)
  })

  it('accepts an exported state', () => {
    const state = { ...emptyState(), cards: { q1: card }, attempts: [attempt], settingsUpdatedAt: 5 }
    const res = parseBackup(JSON.stringify(state))
    expect(res).toMatchObject({ ok: true, skipped: 0 })
    if (!res.ok) return
    expect(res.data.cards.q1).toEqual(card)
    expect(res.data.attempts).toHaveLength(1)
    expect(res.data.settingsUpdatedAt).toBe(5)
  })

  it('drops broken entries and mistyped settings', () => {
    const state = {
      version: 1,
      cards: { q1: card, bad: { itemId: 'bad' } },
      attempts: [attempt, { ...attempt, id: 'a2', mode: 'party' }],
      settings: { theme: 'neon', dailyGoal: '50', displayName: 'Оля' },
      settingsUpdatedAt: 9,
    }
    const res = parseBackup(JSON.stringify(state))
    expect(res.ok && res.skipped).toBe(2)
    if (!res.ok) return
    expect(Object.keys(res.data.cards)).toEqual(['q1'])
    expect(res.data.settings).toMatchObject({ theme: 'system', dailyGoal: 30, displayName: 'Оля' })
  })
})

describe('backupFileName', () => {
  it('uses the local date', () => {
    expect(backupFileName(new Date(2026, 0, 5, 10).getTime())).toBe('trenazher-backup-2026-01-05.json')
  })
})
