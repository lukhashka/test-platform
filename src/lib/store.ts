import { useSyncExternalStore } from 'react'
import type { Attempt, CardState, ProgressState, Settings } from '../types'
import { applyAnswer, mergeCard, newCard } from './srs'

// ─────────────────────────────────────────────────────────────
// Local-first progress store.
// One ProgressState per "profile key": 'guest' or a Supabase user id.
// The sync layer (src/lib/sync.ts) listens via onLocalChange() and
// pushes changes; it applies remote data via mergeRemote().
// ─────────────────────────────────────────────────────────────

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  shuffleQuestions: true,
  shuffleChoices: true,
  showHintCount: true,
  examMinutes: 20,
  examQuestionCount: 0,
  dailyGoal: 30,
  displayName: '',
}

export function emptyState(): ProgressState {
  return { version: 1, cards: {}, attempts: [], settings: { ...DEFAULT_SETTINGS }, settingsUpdatedAt: 0 }
}

const storageKey = (profile: string) => `tp:progress:${profile}`

function load(profile: string): ProgressState {
  try {
    const raw = localStorage.getItem(storageKey(profile))
    if (!raw) return emptyState()
    const parsed = JSON.parse(raw) as ProgressState
    return { ...emptyState(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } }
  } catch {
    return emptyState()
  }
}

/** What changed, so the sync layer can push only that. */
export type LocalChange =
  | { type: 'cards'; cards: CardState[] }
  | { type: 'attempt'; attempt: Attempt }
  | { type: 'settings'; settings: Settings; updatedAt: number }
  | { type: 'reset' }

let profile = 'guest'
let state: ProgressState = load(profile)
const listeners = new Set<() => void>()
const changeListeners = new Set<(c: LocalChange, profile: string) => void>()

function commit(next: ProgressState, change?: LocalChange) {
  state = next
  try {
    localStorage.setItem(storageKey(profile), JSON.stringify(state))
  } catch {
    // storage full or unavailable: keep working in memory
  }
  listeners.forEach((l) => l())
  if (change) changeListeners.forEach((l) => l(change, profile))
}

export const store = {
  getState: () => state,
  getProfile: () => profile,

  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /** Sync layer hook: called after every local mutation. */
  onLocalChange(listener: (c: LocalChange, profile: string) => void) {
    changeListeners.add(listener)
    return () => changeListeners.delete(listener)
  },

  /** Switch to another profile ('guest' or a user id). */
  switchProfile(next: string) {
    if (next === profile) return
    profile = next
    state = load(profile)
    listeners.forEach((l) => l())
  },

  /** Whether a profile has any local data (used to offer guest → account migration). */
  hasData(p: string) {
    const s = p === profile ? state : load(p)
    return s.attempts.length > 0 || Object.keys(s.cards).length > 0
  },

  /** Read another profile's state without switching (e.g. guest data to migrate). */
  peek(p: string): ProgressState {
    return p === profile ? state : load(p)
  },

  clearProfile(p: string) {
    localStorage.removeItem(storageKey(p))
    if (p === profile) commit(emptyState())
  },

  recordAnswer(itemId: string, setId: string, correct: boolean, now = Date.now()) {
    const prev = state.cards[itemId] ?? newCard(itemId, setId, now)
    const card = applyAnswer(prev, correct, now)
    commit({ ...state, cards: { ...state.cards, [itemId]: card } }, { type: 'cards', cards: [card] })
  },

  saveAttempt(attempt: Attempt) {
    if (state.attempts.some((a) => a.id === attempt.id)) return
    commit({ ...state, attempts: [...state.attempts, attempt] }, { type: 'attempt', attempt })
  },

  updateSettings(patch: Partial<Settings>) {
    const now = Date.now()
    const settings = { ...state.settings, ...patch }
    commit({ ...state, settings, settingsUpdatedAt: now }, { type: 'settings', settings, updatedAt: now })
  },

  resetProgress() {
    commit({ ...emptyState(), settings: state.settings, settingsUpdatedAt: state.settingsUpdatedAt }, { type: 'reset' })
  },

  /**
   * Merge data that came from the server (or from the guest profile).
   * Does NOT emit a LocalChange, so it never echoes back to the server.
   */
  mergeRemote(remote: Partial<Pick<ProgressState, 'cards' | 'attempts' | 'settings' | 'settingsUpdatedAt'>>) {
    const cards = { ...state.cards }
    for (const c of Object.values(remote.cards ?? {})) {
      const merged = mergeCard(cards[c.itemId], c)
      if (merged) cards[c.itemId] = merged
    }
    const known = new Set(state.attempts.map((a) => a.id))
    const attempts = [...state.attempts, ...(remote.attempts ?? []).filter((a) => !known.has(a.id))].sort(
      (a, b) => a.startedAt - b.startedAt,
    )
    let { settings, settingsUpdatedAt } = state
    if (remote.settings && (remote.settingsUpdatedAt ?? 0) > settingsUpdatedAt) {
      settings = { ...DEFAULT_SETTINGS, ...remote.settings }
      settingsUpdatedAt = remote.settingsUpdatedAt ?? 0
    }
    commit({ ...state, cards, attempts, settings, settingsUpdatedAt })
  },
}

export function useProgress(): ProgressState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState)
}

export function useSettings(): Settings {
  return useProgress().settings
}
