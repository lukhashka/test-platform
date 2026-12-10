import { useEffect, useMemo, useState } from 'react'
import { itemIndex } from '../content'
import { useAuth } from '../lib/auth'
import { dueCount, type IdFilter } from '../lib/stats'
import { useProgress } from '../lib/store'

/** Current time, refreshed every `intervalMs` (due counts, greetings). */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

/** Cards due for review now, limited to items that exist in the content (or to `only`). */
export function useDueCount(only: IdFilter = itemIndex): number {
  const { cards } = useProgress()
  const now = useNow()
  return useMemo(() => dueCount(cards, now, only), [cards, now, only])
}

/** User-facing name: the one from settings first, then the account's. */
export function useDisplayName(): string {
  const { settings } = useProgress()
  const { user } = useAuth()
  return settings.displayName.trim() || user?.displayName.trim() || ''
}
