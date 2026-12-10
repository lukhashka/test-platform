import type { Mode } from '../../types'

export const MODE_LABELS: Record<Mode, string> = {
  practice: 'Тренування',
  exam: 'Іспит',
  review: 'Повторення',
  flashcards: 'Картки',
  'terms-quiz': 'Вгадай термін',
}

/** Ukrainian plural: plural(3, ['відповідь', 'відповіді', 'відповідей']) → 'відповіді'. */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export const pickHint = (n: number) => `Обери ${n} ${plural(n, ['відповідь', 'відповіді', 'відповідей'])}`

/** 754 → "12:34" */
export function clock(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 754 → "12 хв 34 с" */
export function duration(totalSec: number): string {
  const m = Math.floor(totalSec / 60)
  const s = Math.round(totalSec % 60)
  return m > 0 ? `${m} хв ${s} с` : `${s} с`
}

const relative = new Intl.RelativeTimeFormat('uk', { numeric: 'auto' })

/** Epoch ms in the future → "через 10 хвилин", "завтра", "через 3 дні". */
export function fromNow(at: number, now = Date.now()): string {
  const min = Math.round((at - now) / 60_000)
  if (min < 1) return 'вже зараз'
  if (min < 60) return relative.format(min, 'minute')
  const hours = Math.round(min / 60)
  if (hours < 24) return relative.format(hours, 'hour')
  return relative.format(Math.round(hours / 24), 'day')
}

export const percent = (score: number) => `${Math.round(score * 100)}%`
