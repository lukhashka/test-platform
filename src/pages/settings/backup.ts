import { DEFAULT_SETTINGS } from '../../lib/store'
import type { AnswerLog, Attempt, CardState, Mode, ProgressState, Settings } from '../../types'

// Backup = the ProgressState as JSON. Import validates every entry and
// drops what doesn't look right, so a damaged file can't break the store.

export type BackupData = Pick<ProgressState, 'cards' | 'attempts'> & Partial<Pick<ProgressState, 'settings' | 'settingsUpdatedAt'>>

export type ParseResult = { ok: true; data: BackupData; skipped: number } | { ok: false; error: string }

const MODES: Mode[] = ['practice', 'exam', 'review', 'flashcards', 'terms-quiz']

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const nums = (o: Obj, keys: string[]) => keys.every((k) => isNum(o[k]))

function isCard(v: unknown): v is CardState {
  return isObj(v) && isStr(v.itemId) && isStr(v.setId) && nums(v, ['box', 'due', 'seen', 'correct', 'wrong', 'lastAt', 'updatedAt'])
}

function isAnswer(v: unknown): v is AnswerLog {
  return isObj(v) && isStr(v.itemId) && typeof v.correct === 'boolean' && isNum(v.score) && isNum(v.at)
}

function isAttempt(v: unknown): v is Attempt {
  return (
    isObj(v) &&
    isStr(v.id) &&
    MODES.includes(v.mode as Mode) &&
    (v.setId === null || isStr(v.setId)) &&
    nums(v, ['startedAt', 'finishedAt', 'total', 'correct', 'score', 'durationSec']) &&
    Array.isArray(v.answers) &&
    v.answers.every(isAnswer)
  )
}

/** Known settings keys with the right type; unknown or mistyped keys are ignored. */
function pickSettings(v: unknown): Settings | undefined {
  if (!isObj(v)) return undefined
  const out: Settings = { ...DEFAULT_SETTINGS }
  const target = out as unknown as Obj
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof v[key] === typeof target[key]) target[key] = v[key]
  }
  if (!['system', 'light', 'dark'].includes(out.theme)) out.theme = DEFAULT_SETTINGS.theme
  return out
}

export function parseBackup(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Це не схоже на файл резервної копії (некоректний JSON).' }
  }
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.cards) || !Array.isArray(raw.attempts)) {
    return { ok: false, error: 'У файлі немає даних прогресу тренажера.' }
  }
  const cardValues = Object.values(raw.cards)
  const cards: Record<string, CardState> = {}
  for (const c of cardValues.filter(isCard)) cards[c.itemId] = c
  const attempts = raw.attempts.filter(isAttempt)
  const skipped = cardValues.length - Object.keys(cards).length + raw.attempts.length - attempts.length

  const settings = pickSettings(raw.settings)
  const data: BackupData = { cards, attempts }
  if (settings && isNum(raw.settingsUpdatedAt)) {
    data.settings = settings
    data.settingsUpdatedAt = raw.settingsUpdatedAt
  }
  return { ok: true, data, skipped }
}

export function backupFileName(now = Date.now()): string {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `trenazher-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

/** Triggers a browser download of the progress as JSON. */
export function downloadBackup(state: ProgressState) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
