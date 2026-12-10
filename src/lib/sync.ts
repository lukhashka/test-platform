import type { SupabaseClient } from '@supabase/supabase-js'
import type { Attempt, AttemptConfig, CardState, Settings } from '../types'
import type { LocalChange, store as appStore } from './store'

// ─────────────────────────────────────────────────────────────
// Sync engine: local store ⇄ Supabase.
//
//  • Local-first: every local change goes to a persistent outbox in
//    localStorage (tp:outbox:<userId>) and is pushed later (debounced,
//    on `online`, when the tab is hidden, on an interval). Offline
//    changes therefore survive a reload.
//  • Cards are coalesced by itemId; the server keeps the newest
//    updatedAt (RPC upsert_cards), so stale devices never win.
//  • Pull: profile settings + card_states + attempts, paginated,
//    incremental by server time (synced_at / created_at cursors).
//  • Reset: RPC reset_progress(p_before) deletes server rows and stores
//    profiles.progress_reset_at; other devices drop their old copies.
//
// The Supabase client, the store and the browser environment are all
// injected, so the engine is testable in plain node (see sync.test.ts).
// ─────────────────────────────────────────────────────────────

export type SyncStatus = 'disabled' | 'idle' | 'syncing' | 'error' | 'offline'

export interface SyncSnapshot {
  status: SyncStatus
  /** epoch ms of the last successful push/pull, null if never. */
  lastSyncedAt: number | null
  /** Ukrainian, user-facing; null unless status === 'error'. */
  error: string | null
  /** Local changes not yet on the server. */
  pending: number
}

export const DISABLED_SNAPSHOT: SyncSnapshot = { status: 'disabled', lastSyncedAt: null, error: null, pending: 0 }

type Store = typeof appStore

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** The slice of window/document the engine needs; null in tests. */
export interface BrowserEnv {
  isOnline(): boolean
  isVisible(): boolean
  /** Subscribe to online/offline/visibility/focus events; returns an unsubscribe fn. */
  listen(handlers: { online(): void; offline(): void; visible(): void; hidden(): void }): () => void
}

export interface SyncEngineOptions {
  client: SupabaseClient
  store: Store
  storage?: KeyValueStorage
  env?: BrowserEnv | null
  /** Debounce before pushing local changes. Default 1500 ms. */
  debounceMs?: number
  /** Background tick (push leftovers, periodic pull). Default 30 s; 0 disables. */
  intervalMs?: number
  /** Pull again on focus/visible if the last pull is older than this. Default 60 s. */
  pullStaleMs?: number
  /** Periodic pull from the background tick while visible. Default 3 min. */
  pullEveryMs?: number
  now?: () => number
}

/** Persistent queue of changes not yet pushed (per user). */
export interface Outbox {
  cards: Record<string, CardState>
  attempts: Record<string, Attempt>
  settings: { settings: Settings; updatedAt: number } | null
  /** Pending server-side reset (epoch ms), pushed before anything else. */
  resetAt: number | null
}

interface SyncMeta {
  /** Newest reset (epoch ms) this device knows about; older remote rows are ignored. */
  resetAt: number
  /** Max server time (epoch ms) seen in card_states.synced_at / attempts.created_at. */
  cardsCursor: number | null
  attemptsCursor: number | null
  lastPullAt: number
  lastSyncedAt: number | null
}

export const GUEST_PROFILE = 'guest'
export const outboxKey = (userId: string) => `tp:outbox:${userId}`
const metaKey = (userId: string) => `tp:sync:${userId}`

const PAGE = 1000 // PostgREST default max-rows
const CARD_CHUNK = 500
const ATTEMPT_CHUNK = 50
/** Re-read rows this much older than the cursor (transactions may commit out of order). */
const CURSOR_OVERLAP_MS = 5 * 60_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const emptyOutbox = (): Outbox => ({ cards: {}, attempts: {}, settings: null, resetAt: null })
const emptyMeta = (): SyncMeta => ({ resetAt: 0, cardsCursor: null, attemptsCursor: null, lastPullAt: 0, lastSyncedAt: null })

export function outboxSize(o: Outbox): number {
  return Object.keys(o.cards).length + Object.keys(o.attempts).length + (o.settings ? 1 : 0) + (o.resetAt != null ? 1 : 0)
}

// ── Row mapping ──────────────────────────────────────────────

interface CardRow {
  item_id: string
  set_id: string
  box: number
  due: number
  seen: number
  correct: number
  wrong: number
  last_at: number
  updated_at: number
  synced_at: string
  starred?: boolean | null // migration 002
}

interface AttemptRow {
  id: string
  mode: Attempt['mode']
  set_id: string | null
  started_at: number
  finished_at: number
  total: number
  correct: number
  score: number
  duration_sec: number
  answers: Attempt['answers'] | null
  created_at: string
  config?: AttemptConfig | null // migration 002
}

interface ProfileRow {
  settings: Partial<Settings> | null
  settings_updated_at: number | null
  progress_reset_at: number | null
}

const CARD_COLS_V1 = 'item_id,set_id,box,due,seen,correct,wrong,last_at,updated_at,synced_at'
const ATTEMPT_COLS_V1 = 'id,mode,set_id,started_at,finished_at,total,correct,score,duration_sec,answers,created_at'
// card_states.starred / attempts.config come from supabase/migrations/002_starred.sql. Until it has
// run, selecting them fails (42703 "column … does not exist") and pulls retry with the V1 columns.
// Pushes need no fallback: the RPCs read known JSON keys and ignore the rest.
const CARD_COLS = `${CARD_COLS_V1},starred`
const ATTEMPT_COLS = `${ATTEMPT_COLS_V1},config`

const num = (v: unknown) => Number(v) || 0
const MISSING_COLUMN_RE = /column .*does not exist|could not find .*column/i

function rowToCard(r: CardRow): CardState {
  return {
    itemId: r.item_id,
    setId: r.set_id,
    box: num(r.box),
    due: num(r.due),
    seen: num(r.seen),
    correct: num(r.correct),
    wrong: num(r.wrong),
    lastAt: num(r.last_at),
    updatedAt: num(r.updated_at),
    ...(r.starred ? { starred: true } : {}),
  }
}

function rowToAttempt(r: AttemptRow): Attempt {
  return {
    id: r.id,
    mode: r.mode,
    setId: r.set_id,
    startedAt: num(r.started_at),
    finishedAt: num(r.finished_at),
    total: num(r.total),
    correct: num(r.correct),
    score: num(r.score),
    durationSec: num(r.duration_sec),
    answers: r.answers ?? [],
    ...(r.config && typeof r.config === 'object' ? { config: r.config } : {}),
  }
}

// ── Errors ───────────────────────────────────────────────────

interface RemoteError {
  message?: string
  code?: string
  status?: number
  name?: string
}

class SyncFailure extends Error {
  constructor(
    readonly offline: boolean,
    message: string,
  ) {
    super(message)
  }
}

function toFailure(err: RemoteError | null | undefined, status?: number): SyncFailure {
  const msg = err?.message ?? ''
  const code = err?.code ?? ''
  const st = status ?? err?.status
  if (st === 0 || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg) || err?.name === 'AuthRetryableFetchError') {
    return new SyncFailure(true, 'Немає з’єднання з сервером')
  }
  if (st === 401 || code === 'PGRST301' || code === 'PGRST303' || /jwt/i.test(msg)) {
    return new SyncFailure(false, 'Сесія застаріла. Вийдіть з акаунта й увійдіть знову.')
  }
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883') {
    return new SyncFailure(false, 'Сервер синхронізації не налаштовано (потрібно виконати supabase/schema.sql).')
  }
  if (code === '42501' || st === 403) {
    return new SyncFailure(false, 'Сервер відхилив доступ до даних. Спробуйте вийти й увійти знову.')
  }
  return new SyncFailure(false, `Не вдалося синхронізувати${msg ? `: ${msg}` : ''}`)
}

/** Await a supabase-js builder/promise and throw a SyncFailure on error. */
async function run<T>(p: PromiseLike<{ data: T; error: RemoteError | null; status?: number }>): Promise<T> {
  let res: { data: T; error: RemoteError | null; status?: number }
  try {
    res = await p
  } catch (e) {
    throw toFailure(e as RemoteError)
  }
  if (res.error) throw toFailure(res.error, res.status)
  return res.data
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

// ── Default browser environment ──────────────────────────────

export function browserEnv(): BrowserEnv | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null
  return {
    isOnline: () => navigator.onLine !== false,
    isVisible: () => document.visibilityState !== 'hidden',
    listen(h) {
      const onVis = () => (document.visibilityState === 'hidden' ? h.hidden() : h.visible())
      const onFocus = () => h.visible()
      const onHide = () => h.hidden()
      window.addEventListener('online', h.online)
      window.addEventListener('offline', h.offline)
      window.addEventListener('focus', onFocus)
      window.addEventListener('pagehide', onHide)
      document.addEventListener('visibilitychange', onVis)
      return () => {
        window.removeEventListener('online', h.online)
        window.removeEventListener('offline', h.offline)
        window.removeEventListener('focus', onFocus)
        window.removeEventListener('pagehide', onHide)
        document.removeEventListener('visibilitychange', onVis)
      }
    },
  }
}

// ── Engine ───────────────────────────────────────────────────

export class SyncEngine {
  private readonly client: SupabaseClient
  private readonly store: Store
  private readonly storage: KeyValueStorage
  private readonly env: BrowserEnv | null
  private readonly debounceMs: number
  private readonly intervalMs: number
  private readonly pullStaleMs: number
  private readonly pullEveryMs: number
  private readonly now: () => number

  private userId: string | null = null
  private startPromise: Promise<void> | null = null
  private cleanups: (() => void)[] = []
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private chain: Promise<unknown> = Promise.resolve()
  private queuedFlush: Promise<boolean> | null = null
  private queuedPull: Promise<boolean> | null = null
  private snapshot: SyncSnapshot = DISABLED_SNAPSHOT
  private readonly listeners = new Set<() => void>()
  /** Tables whose migration-002 columns the server does not have yet (pull without them). */
  private readonly legacyTables = new Set<string>()

  constructor(opts: SyncEngineOptions) {
    this.client = opts.client
    this.store = opts.store
    this.storage = opts.storage ?? globalThis.localStorage
    this.env = opts.env === undefined ? browserEnv() : opts.env
    this.debounceMs = opts.debounceMs ?? 1500
    this.intervalMs = opts.intervalMs ?? 30_000
    this.pullStaleMs = opts.pullStaleMs ?? 60_000
    this.pullEveryMs = opts.pullEveryMs ?? 3 * 60_000
    this.now = opts.now ?? Date.now
  }

  // ── public API ──

  getSnapshot = (): SyncSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getUserId(): string | null {
    return this.userId
  }

  /**
   * Start syncing for a signed-in user: switch the store to the user's
   * profile, migrate guest data, push the outbox and pull the server state.
   * Idempotent for the same user. Resolves when the first sync finishes
   * (it never rejects; failures are reported via the snapshot).
   */
  start(userId: string): Promise<void> {
    if (this.userId === userId && this.startPromise) return this.startPromise
    if (this.userId) this.stop()

    this.userId = userId
    this.store.switchProfile(userId)
    const meta = this.readMeta(userId)
    this.setSnapshot({ status: 'idle', lastSyncedAt: meta.lastSyncedAt, error: null, pending: outboxSize(this.readOutbox(userId)) })

    const offChange = this.store.onLocalChange((c, profile) => this.onLocalChange(c, profile))
    this.cleanups.push(() => void offChange())
    if (this.env) {
      this.cleanups.push(
        this.env.listen({
          online: () => void this.syncNow(),
          offline: () => this.patchSnapshot({ status: 'offline', error: null }),
          visible: () => {
            if (this.now() - this.readMeta(userId).lastPullAt > this.pullStaleMs) void this.syncNow()
            else if (this.hasPending()) void this.flush()
          },
          hidden: () => {
            if (this.hasPending()) void this.flush() // best effort; the outbox persists anyway
          },
        }),
      )
    }
    if (this.intervalMs > 0) {
      const t = setInterval(() => this.tick(), this.intervalMs)
      this.cleanups.push(() => clearInterval(t))
    }

    this.migrateGuest(userId)
    this.startPromise = this.syncNow()
    return this.startPromise
  }

  /** Stop syncing (sign-out). Pending changes stay in the user's outbox for next time. */
  stop() {
    this.cleanups.forEach((f) => f())
    this.cleanups = []
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = null
    this.userId = null
    this.startPromise = null
    this.queuedFlush = null
    this.queuedPull = null
    this.setSnapshot(DISABLED_SNAPSHOT)
  }

  /** Push pending changes, then pull. */
  async syncNow(): Promise<void> {
    const ok = await this.flush()
    if (ok) await this.pull()
  }

  /** Push the outbox. Resolves true if the push succeeded (or there was nothing to push). */
  flush(): Promise<boolean> {
    if (!this.userId) return Promise.resolve(false)
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.queuedFlush) return this.queuedFlush
    const uid = this.userId
    const p = this.exclusive(() => {
      this.queuedFlush = null
      return this.doFlush(uid)
    })
    this.queuedFlush = p
    return p
  }

  /** Pull server state into the store. Resolves true on success. */
  pull(): Promise<boolean> {
    if (!this.userId) return Promise.resolve(false)
    if (this.queuedPull) return this.queuedPull
    const uid = this.userId
    const p = this.exclusive(() => {
      this.queuedPull = null
      return this.doPull(uid)
    })
    this.queuedPull = p
    return p
  }

  /** Current outbox of a user (for tests/diagnostics). */
  readOutbox(userId: string): Outbox {
    try {
      const raw = this.storage.getItem(outboxKey(userId))
      if (!raw) return emptyOutbox()
      return { ...emptyOutbox(), ...(JSON.parse(raw) as Partial<Outbox>) }
    } catch {
      return emptyOutbox()
    }
  }

  // ── local changes → outbox ──

  private onLocalChange(c: LocalChange, profile: string) {
    const uid = this.userId
    if (!uid || profile !== uid) return
    const box = this.readOutbox(uid)
    switch (c.type) {
      case 'cards':
        for (const card of c.cards) addCard(box, card)
        break
      case 'attempt':
        box.attempts[c.attempt.id] = c.attempt
        break
      case 'settings':
        if (!box.settings || c.updatedAt >= box.settings.updatedAt) box.settings = { settings: c.settings, updatedAt: c.updatedAt }
        break
      case 'reset': {
        const at = this.now()
        box.cards = {}
        box.attempts = {}
        box.resetAt = Math.max(box.resetAt ?? 0, at)
        const meta = this.readMeta(uid)
        meta.resetAt = Math.max(meta.resetAt, at)
        this.writeMeta(uid, meta)
        break
      }
    }
    this.writeOutbox(uid, box)
    this.scheduleFlush()
  }

  /**
   * Guest → account: merge the guest profile's progress into the account
   * (local store), queue it for upload and clear the guest profile.
   */
  private migrateGuest(uid: string) {
    if (uid === GUEST_PROFILE) return
    const guest = this.store.peek(GUEST_PROFILE)
    const hasProgress = Object.keys(guest.cards).length > 0 || guest.attempts.length > 0
    if (!hasProgress && guest.settingsUpdatedAt === 0) return

    this.store.mergeRemote({
      cards: guest.cards,
      attempts: guest.attempts,
      settings: guest.settings,
      settingsUpdatedAt: guest.settingsUpdatedAt,
    })
    const merged = this.store.getState()
    const box = this.readOutbox(uid)
    for (const id of Object.keys(guest.cards)) {
      const card = merged.cards[id]
      if (card) addCard(box, card)
    }
    for (const a of guest.attempts) box.attempts[a.id] = a
    if (guest.settingsUpdatedAt > 0 && merged.settingsUpdatedAt === guest.settingsUpdatedAt) {
      box.settings = { settings: merged.settings, updatedAt: merged.settingsUpdatedAt }
    }
    this.writeOutbox(uid, box)
    this.store.clearProfile(GUEST_PROFILE)
  }

  // ── push ──

  private async doFlush(uid: string): Promise<boolean> {
    if (this.userId !== uid) return false
    let box = this.readOutbox(uid)
    if (outboxSize(box) === 0) return true
    if (this.env && !this.env.isOnline()) {
      this.patchSnapshot({ status: 'offline', error: null })
      return false
    }
    this.patchSnapshot({ status: 'syncing' })
    try {
      // 1. Reset first, so later cards are not deleted by it.
      if (box.resetAt != null) {
        const at = box.resetAt
        await run(this.client.rpc('reset_progress', { p_before: at }))
        box = this.readOutbox(uid)
        if (box.resetAt === at) box.resetAt = null
        this.writeOutbox(uid, box)
      }

      // 2. Cards (coalesced by itemId).
      for (const part of chunks(Object.values(box.cards), CARD_CHUNK)) {
        await run(this.client.rpc('upsert_cards', { cards: part }))
        const cur = this.readOutbox(uid)
        for (const c of part) if (cur.cards[c.itemId]?.updatedAt === c.updatedAt) delete cur.cards[c.itemId]
        this.writeOutbox(uid, cur)
      }

      // 3. Attempts (append-only; duplicates ignored server-side).
      box = this.readOutbox(uid)
      const invalid = Object.values(box.attempts).filter((a) => !UUID_RE.test(a.id))
      if (invalid.length) {
        console.warn('[sync] attempts with non-UUID ids are kept local only:', invalid.map((a) => a.id))
        for (const a of invalid) delete box.attempts[a.id]
        this.writeOutbox(uid, box)
      }
      for (const part of chunks(Object.values(box.attempts), ATTEMPT_CHUNK)) {
        await run(this.client.rpc('insert_attempts', { items: part }))
        const cur = this.readOutbox(uid)
        for (const a of part) delete cur.attempts[a.id]
        this.writeOutbox(uid, cur)
      }

      // 4. Settings (last-write-wins by updatedAt).
      box = this.readOutbox(uid)
      if (box.settings) {
        const s = box.settings
        await run(this.client.rpc('save_settings', { p_settings: s.settings, p_updated_at: s.updatedAt }))
        const cur = this.readOutbox(uid)
        if (cur.settings?.updatedAt === s.updatedAt) cur.settings = null
        this.writeOutbox(uid, cur)
      }

      if (this.userId !== uid) return false
      const meta = this.readMeta(uid)
      meta.lastSyncedAt = this.now()
      this.writeMeta(uid, meta)
      this.patchSnapshot({ status: 'idle', error: null, lastSyncedAt: meta.lastSyncedAt })
      return true
    } catch (e) {
      this.fail(uid, e)
      return false
    }
  }

  // ── pull ──

  private async doPull(uid: string): Promise<boolean> {
    if (this.userId !== uid) return false
    // A local reset that has not reached the server yet: pulling now would bring old rows back.
    if (this.readOutbox(uid).resetAt != null) return false
    if (this.env && !this.env.isOnline()) {
      this.patchSnapshot({ status: 'offline', error: null })
      return false
    }
    this.patchSnapshot({ status: 'syncing' })
    try {
      const meta = this.readMeta(uid)
      const profile = await run<ProfileRow | null>(
        this.client.from('profiles').select('settings,settings_updated_at,progress_reset_at').eq('id', uid).maybeSingle(),
      )
      const remoteReset = num(profile?.progress_reset_at)
      if (this.userId !== uid) return false
      if (remoteReset > meta.resetAt) {
        // Reset done on another device: drop local copies older than it.
        this.store.applyRemoteReset(remoteReset)
        const box = this.readOutbox(uid)
        for (const c of Object.values(box.cards)) if (c.updatedAt <= remoteReset) delete box.cards[c.itemId]
        for (const a of Object.values(box.attempts)) if (a.startedAt <= remoteReset) delete box.attempts[a.id]
        this.writeOutbox(uid, box)
        meta.resetAt = remoteReset
      }

      const cardRows = await this.fetchCompat<CardRow>('card_states', CARD_COLS, CARD_COLS_V1, 'synced_at', 'item_id', uid, meta.cardsCursor)
      const attemptRows = await this.fetchCompat<AttemptRow>('attempts', ATTEMPT_COLS, ATTEMPT_COLS_V1, 'created_at', 'id', uid, meta.attemptsCursor)
      if (this.userId !== uid) return false

      const cards: Record<string, CardState> = {}
      for (const r of cardRows) {
        const c = rowToCard(r)
        if (c.updatedAt > meta.resetAt) cards[c.itemId] = c
      }
      const attempts = attemptRows.map(rowToAttempt).filter((a) => a.startedAt > meta.resetAt)
      const settingsUpdatedAt = num(profile?.settings_updated_at)
      this.store.mergeRemote({
        cards,
        attempts,
        ...(profile?.settings ? { settings: profile.settings as Settings, settingsUpdatedAt } : {}),
      })

      meta.cardsCursor = maxTime(meta.cardsCursor, cardRows.map((r) => r.synced_at))
      meta.attemptsCursor = maxTime(meta.attemptsCursor, attemptRows.map((r) => r.created_at))
      meta.lastPullAt = this.now()
      meta.lastSyncedAt = meta.lastPullAt
      this.writeMeta(uid, meta)
      this.patchSnapshot({ status: 'idle', error: null, lastSyncedAt: meta.lastSyncedAt })
      return true
    } catch (e) {
      this.fail(uid, e)
      return false
    }
  }

  /** fetchAll with the newest columns; if the server lacks them (migration not run), the V1 set. */
  private async fetchCompat<T>(table: string, cols: string, colsV1: string, timeCol: string, keyCol: string, uid: string, cursor: number | null): Promise<T[]> {
    if (!this.legacyTables.has(table)) {
      try {
        return await this.fetchAll<T>(table, cols, timeCol, keyCol, uid, cursor)
      } catch (e) {
        if (!(e instanceof SyncFailure) || !MISSING_COLUMN_RE.test(e.message)) throw e
        this.legacyTables.add(table)
      }
    }
    return this.fetchAll<T>(table, colsV1, timeCol, keyCol, uid, cursor)
  }

  private async fetchAll<T>(table: string, cols: string, timeCol: string, keyCol: string, uid: string, cursor: number | null): Promise<T[]> {
    const rows: T[] = []
    const since = cursor != null ? new Date(cursor - CURSOR_OVERLAP_MS).toISOString() : null
    for (let from = 0; ; from += PAGE) {
      let q = this.client.from(table).select(cols).eq('user_id', uid)
      if (since) q = q.gt(timeCol, since)
      const page = await run<T[] | null>(
        q
          .order(timeCol, { ascending: true })
          .order(keyCol, { ascending: true })
          .range(from, from + PAGE - 1) as unknown as PromiseLike<{ data: T[] | null; error: RemoteError | null; status?: number }>,
      )
      const list = page ?? []
      rows.push(...list)
      if (list.length < PAGE) break
    }
    return rows
  }

  // ── helpers ──

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn)
    this.chain = p.catch(() => undefined)
    return p
  }

  private scheduleFlush() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      void this.flush()
    }, this.debounceMs)
  }

  private tick() {
    const uid = this.userId
    if (!uid) return
    if (this.env && !this.env.isOnline()) return
    if (this.hasPending()) void this.flush()
    const visible = this.env ? this.env.isVisible() : true
    if (visible && this.now() - this.readMeta(uid).lastPullAt > this.pullEveryMs) void this.pull()
  }

  private hasPending(): boolean {
    return !!this.userId && outboxSize(this.readOutbox(this.userId)) > 0
  }

  private fail(uid: string, e: unknown) {
    if (this.userId !== uid) return
    const f = e instanceof SyncFailure ? e : toFailure(e as RemoteError)
    if (f.offline) this.patchSnapshot({ status: 'offline', error: null })
    else {
      console.warn('[sync]', e)
      this.patchSnapshot({ status: 'error', error: f.message })
    }
  }

  private writeOutbox(uid: string, box: Outbox) {
    try {
      if (outboxSize(box) === 0) this.storage.removeItem(outboxKey(uid))
      else this.storage.setItem(outboxKey(uid), JSON.stringify(box))
    } catch {
      // storage full: the change is still in the progress store; a later full sync can recover it
    }
    if (this.userId === uid) this.patchSnapshot({ pending: outboxSize(box) })
  }

  private readMeta(uid: string): SyncMeta {
    try {
      const raw = this.storage.getItem(metaKey(uid))
      return raw ? { ...emptyMeta(), ...(JSON.parse(raw) as Partial<SyncMeta>) } : emptyMeta()
    } catch {
      return emptyMeta()
    }
  }

  private writeMeta(uid: string, meta: SyncMeta) {
    try {
      this.storage.setItem(metaKey(uid), JSON.stringify(meta))
    } catch {
      // ignore
    }
  }

  private patchSnapshot(patch: Partial<SyncSnapshot>) {
    if (!this.userId) return
    this.setSnapshot({ ...this.snapshot, ...patch })
  }

  private setSnapshot(next: SyncSnapshot) {
    const cur = this.snapshot
    if (
      cur.status === next.status &&
      cur.lastSyncedAt === next.lastSyncedAt &&
      cur.error === next.error &&
      cur.pending === next.pending
    )
      return
    this.snapshot = next
    this.listeners.forEach((l) => l())
  }
}

function addCard(box: Outbox, card: CardState) {
  const prev = box.cards[card.itemId]
  if (!prev || card.updatedAt >= prev.updatedAt) box.cards[card.itemId] = card
}

function maxTime(cur: number | null, values: string[]): number | null {
  let max = cur
  for (const v of values) {
    const t = Date.parse(v)
    if (!Number.isNaN(t) && (max == null || t > max)) max = t
  }
  return max
}

export function createSyncEngine(opts: SyncEngineOptions): SyncEngine {
  return new SyncEngine(opts)
}
