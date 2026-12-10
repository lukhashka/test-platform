import type { Mode } from '../types'

// Ukrainian display helpers shared by the shell pages.

/** Ukrainian plural: plural(5, 'день', 'дні', 'днів') → 'днів'. */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return many
  if (last === 1) return one
  if (last >= 2 && last <= 4) return few
  return many
}

/** "5 днів" */
export const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`

export const percent = (share: number) => `${Math.round(share * 100)}%`

export function duration(sec: number): string {
  const s = Math.round(sec)
  if (s < 60) return `${s} с`
  const min = Math.round(s / 60)
  if (min < 60) return `${min} хв`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} год ${m} хв` : `${h} год`
}

const dateFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' })
const dateTimeFmt = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const shortDate = (ts: number) => dateFmt.format(ts)
export const dateTime = (ts: number) => dateTimeFmt.format(ts)

export function relativeTime(ts: number, now = Date.now()): string {
  const min = Math.floor((now - ts) / 60_000)
  if (min < 1) return 'щойно'
  if (min < 60) return `${min} хв тому`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} год тому`
  return dateTime(ts)
}

export function timeOfDayGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Доброго ранку'
  if (hour >= 12 && hour < 18) return 'Добрий день'
  if (hour >= 18 && hour < 23) return 'Добрий вечір'
  return 'Доброї ночі'
}

export const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру']

export const MODE_LABELS: Record<Mode, string> = {
  practice: 'Тренування',
  exam: 'Іспит',
  review: 'Повторення',
  flashcards: 'Картки',
  'terms-quiz': 'Тест термінів',
}

/** Non-overlapping [start, end) ranges of every occurrence of `phrases` in `text` (case-insensitive). */
export function phraseRanges(text: string, phrases: string[]): [number, number][] {
  const lower = text.toLowerCase()
  const found: [number, number][] = []
  for (const phrase of phrases) {
    const p = phrase.trim().toLowerCase()
    if (!p) continue
    for (let i = lower.indexOf(p); i !== -1; i = lower.indexOf(p, i + p.length)) found.push([i, i + p.length])
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of found) {
    const last = merged.at(-1)
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  return merged
}
