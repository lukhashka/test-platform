import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Attempt, CardState } from '../types'

// The store reads localStorage at import time: install an in-memory one first.
const memory = vi.hoisted(() => {
  const data = new Map<string, string>()
  const storage = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
  ;(globalThis as unknown as { localStorage: typeof storage }).localStorage = storage
  return storage
})

import { emptyState, store } from './store'
import { SyncEngine, outboxKey } from './sync'

const U = '11111111-1111-4111-8111-111111111111'

// ── In-memory fake of the Supabase client (tables + RPCs from supabase/schema.sql) ──

type Row = Record<string, unknown>

function createFakeSupabase(userId: string) {
  const tables: Record<string, Map<string, Row>> = {
    profiles: new Map(),
    card_states: new Map(),
    attempts: new Map(),
  }
  let clock = Date.parse('2026-01-01T00:00:00Z')
  const serverNow = () => new Date((clock += 1000)).toISOString()
  const calls: { kind: 'rpc' | 'select'; name: string; args?: Row }[] = []
  // missingColumns: e.g. 'card_states.starred' = migration 002 not run yet
  const state = { offline: false, missingColumns: new Set<string>() }
  const resetAt = () => Number(tables.profiles.get(userId)?.progress_reset_at ?? 0)
  const profile = () => {
    let p = tables.profiles.get(userId)
    if (!p) {
      p = { id: userId, settings: null, settings_updated_at: 0, progress_reset_at: 0 }
      tables.profiles.set(userId, p)
    }
    return p
  }

  const rpcs: Record<string, (args: Row) => unknown> = {
    upsert_cards({ cards }) {
      let n = 0
      for (const c of cards as CardState[]) {
        if (c.updatedAt <= resetAt()) continue
        const cur = tables.card_states.get(c.itemId)
        if (cur && Number(cur.updated_at) >= c.updatedAt) continue
        // like the SQL: a card without "starred" keeps the stored value
        const starred = c.starred ?? (cur?.starred as boolean | undefined) ?? false
        tables.card_states.set(c.itemId, { ...cardRow(c, serverNow()), starred })
        n++
      }
      return n
    },
    insert_attempts({ items }) {
      let n = 0
      for (const a of items as Attempt[]) {
        if (tables.attempts.has(a.id) || a.startedAt <= resetAt()) continue
        tables.attempts.set(a.id, attemptRow(a, serverNow()))
        n++
      }
      return n
    },
    save_settings({ p_settings, p_updated_at }) {
      const p = profile()
      if (Number(p.settings_updated_at) < Number(p_updated_at)) Object.assign(p, { settings: p_settings, settings_updated_at: p_updated_at })
      return null
    },
    reset_progress({ p_before }) {
      const at = Number(p_before)
      const p = profile()
      p.progress_reset_at = Math.max(Number(p.progress_reset_at), at)
      for (const [k, r] of tables.card_states) if (Number(r.updated_at) <= at) tables.card_states.delete(k)
      for (const [k, r] of tables.attempts) if (Number(r.started_at) <= at) tables.attempts.delete(k)
      return null
    },
  }

  const networkError = { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }

  class Query implements PromiseLike<unknown> {
    private filters: ((r: Row) => boolean)[] = []
    private sorts: string[] = []
    private window: [number, number] | null = null
    private single = false
    private cols: string[] = []
    constructor(private table: string) {}
    select(cols = '') {
      this.cols = cols.split(',').filter(Boolean)
      return this
    }
    eq(col: string, v: unknown) {
      // card_states/attempts rows don't store user_id in the fake (single user)
      if (col !== 'user_id') this.filters.push((r) => r[col] === v)
      return this
    }
    gt(col: string, v: string) {
      this.filters.push((r) => String(r[col]) > v)
      return this
    }
    order(col: string) {
      this.sorts.push(col)
      return this
    }
    range(from: number, to: number) {
      this.window = [from, to]
      return this
    }
    maybeSingle() {
      this.single = true
      return this
    }
    then<A, B>(ok?: ((v: unknown) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
      calls.push({ kind: 'select', name: this.table })
      if (state.offline) return Promise.resolve(networkError).then(ok, fail)
      const missing = this.cols.find((c) => state.missingColumns.has(`${this.table}.${c}`))
      if (missing) {
        const error = { message: `column ${this.table}.${missing} does not exist`, code: '42703' }
        return Promise.resolve({ data: null, error, status: 400 }).then(ok, fail)
      }
      let rows = [...tables[this.table].values()].filter((r) => this.filters.every((f) => f(r)))
      rows.sort((a, b) => {
        for (const s of this.sorts) {
          const x = String(a[s])
          const y = String(b[s])
          if (x !== y) return x < y ? -1 : 1
        }
        return 0
      })
      if (this.window) rows = rows.slice(this.window[0], this.window[1] + 1)
      const data = this.single ? (rows[0] ?? null) : rows.map((r) => ({ ...r }))
      return Promise.resolve({ data, error: null, status: 200 }).then(ok, fail)
    }
  }

  const client = {
    rpc(name: string, args: Row) {
      calls.push({ kind: 'rpc', name, args })
      if (state.offline) return Promise.resolve(networkError)
      return Promise.resolve({ data: rpcs[name](args), error: null, status: 200 })
    },
    from(table: string) {
      return new Query(table)
    },
  }

  return { client: client as unknown as SupabaseClient, tables, calls, state, serverNow }
}

function cardRow(c: CardState, syncedAt: string): Row {
  return {
    item_id: c.itemId,
    set_id: c.setId,
    box: c.box,
    due: c.due,
    seen: c.seen,
    correct: c.correct,
    wrong: c.wrong,
    last_at: c.lastAt,
    updated_at: c.updatedAt,
    synced_at: syncedAt,
    starred: c.starred ?? false,
  }
}

function attemptRow(a: Attempt, createdAt: string): Row {
  return {
    id: a.id,
    mode: a.mode,
    set_id: a.setId,
    started_at: a.startedAt,
    finished_at: a.finishedAt,
    total: a.total,
    correct: a.correct,
    score: a.score,
    duration_sec: a.durationSec,
    answers: a.answers,
    created_at: createdAt,
    config: a.config ?? null,
  }
}

const card = (itemId: string, updatedAt: number, extra: Partial<CardState> = {}): CardState => ({
  itemId,
  setId: 's1',
  box: 1,
  due: updatedAt,
  seen: 1,
  correct: 1,
  wrong: 0,
  lastAt: updatedAt,
  updatedAt,
  ...extra,
})

const attempt = (id: string, startedAt: number): Attempt => ({
  id,
  mode: 'practice',
  setId: 's1',
  startedAt,
  finishedAt: startedAt + 60_000,
  total: 2,
  correct: 1,
  score: 0.5,
  durationSec: 60,
  answers: [],
})

// ── Test harness ──

let engines: SyncEngine[] = []

function makeEngine(fake: ReturnType<typeof createFakeSupabase>) {
  const e = new SyncEngine({ client: fake.client, store, storage: memory, env: null, debounceMs: 60_000, intervalMs: 0 })
  engines.push(e)
  return e
}

beforeEach(() => {
  memory.clear()
  store.switchProfile('__reload__')
  store.switchProfile('guest') // reload the (now empty) guest profile
})

afterEach(() => {
  engines.forEach((e) => e.stop())
  engines = []
})

describe('outbox', () => {
  it('coalesces card changes by itemId and pushes them in one upsert_cards call', async () => {
    const fake = createFakeSupabase(U)
    const engine = makeEngine(fake)
    await engine.start(U)

    const t0 = Date.now()
    store.recordAnswer('q1', 's1', true, t0)
    store.recordAnswer('q1', 's1', false, t0 + 1000)
    store.recordAnswer('q1', 's1', true, t0 + 2000)
    store.recordAnswer('q2', 's1', true, t0 + 3000)

    const box = engine.readOutbox(U)
    expect(Object.keys(box.cards).sort()).toEqual(['q1', 'q2'])
    expect(box.cards.q1).toMatchObject({ seen: 3, correct: 2, wrong: 1, updatedAt: t0 + 2000 })
    expect(memory.getItem(outboxKey(U))).not.toBeNull() // persisted
    expect(engine.getSnapshot().pending).toBe(2)

    fake.calls.length = 0
    expect(await engine.flush()).toBe(true)
    const upserts = fake.calls.filter((c) => c.name === 'upsert_cards')
    expect(upserts).toHaveLength(1)
    expect((upserts[0].args!.cards as CardState[]).map((c) => c.itemId).sort()).toEqual(['q1', 'q2'])
    expect(fake.tables.card_states.get('q1')).toMatchObject({ seen: 3, updated_at: t0 + 2000 })
    expect(memory.getItem(outboxKey(U))).toBeNull()
    expect(engine.getSnapshot()).toMatchObject({ status: 'idle', pending: 0, error: null })
  })

  it('keeps offline changes across a reload and pushes them later', async () => {
    const fake = createFakeSupabase(U)
    const engine = makeEngine(fake)
    await engine.start(U)

    fake.state.offline = true
    const t0 = Date.now()
    store.recordAnswer('q1', 's1', true, t0)
    store.saveAttempt(attempt('22222222-2222-4222-8222-222222222222', t0))
    expect(await engine.flush()).toBe(false)
    expect(engine.getSnapshot().status).toBe('offline')
    expect(engine.getSnapshot().pending).toBe(2)

    // "Reload": a new engine instance reads the persisted outbox.
    engine.stop()
    fake.state.offline = false
    const engine2 = makeEngine(fake)
    await engine2.start(U)
    expect(fake.tables.card_states.has('q1')).toBe(true)
    expect(fake.tables.attempts.size).toBe(1)
    expect(engine2.getSnapshot()).toMatchObject({ status: 'idle', pending: 0 })
  })

  it('ignores local changes of a profile other than the signed-in user', async () => {
    const fake = createFakeSupabase(U)
    const engine = makeEngine(fake)
    await engine.start(U)

    store.switchProfile('guest')
    store.recordAnswer('qg', 's1', true)
    store.switchProfile(U)
    expect(engine.readOutbox(U).cards).toEqual({})
    expect(memory.getItem(outboxKey('guest'))).toBeNull()
  })

  it('never lets a stale card overwrite newer progress (local or remote)', async () => {
    const fake = createFakeSupabase(U)
    fake.tables.card_states.set('q1', cardRow(card('q1', 9_000, { box: 4, seen: 7 }), fake.serverNow()))
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(store.getState().cards.q1).toMatchObject({ box: 4, updatedAt: 9_000 })

    // a stale copy from another device's outbox
    memory.setItem(outboxKey(U), JSON.stringify({ cards: { q1: card('q1', 5_000, { box: 1 }) }, attempts: {}, settings: null, resetAt: null }))
    await engine.syncNow()
    expect(fake.tables.card_states.get('q1')).toMatchObject({ box: 4, updated_at: 9_000 })
    expect(store.getState().cards.q1.box).toBe(4)
  })

  it('pulls more than 1000 rows page by page', async () => {
    const fake = createFakeSupabase(U)
    for (let i = 0; i < 2500; i++) fake.tables.card_states.set(`q${i}`, cardRow(card(`q${i}`, 1000 + i), fake.serverNow()))
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(Object.keys(store.getState().cards)).toHaveLength(2500)
    expect(fake.calls.filter((c) => c.kind === 'select' && c.name === 'card_states')).toHaveLength(3)

    // the next pull is incremental: only recently synced rows come back
    fake.calls.length = 0
    fake.tables.card_states.set('qNew', cardRow(card('qNew', 99_000), fake.serverNow()))
    await engine.pull()
    expect(store.getState().cards.qNew).toBeDefined()
    expect(fake.calls.filter((c) => c.kind === 'select' && c.name === 'card_states')).toHaveLength(1)
  })
})

describe('guest → account migration', () => {
  it('merges guest progress into the account, pushes it and clears the guest profile', async () => {
    const A1 = '33333333-3333-4333-8333-333333333333'
    // guest practice before signing in
    store.recordAnswer('q1', 's1', true, 1_000)
    store.recordAnswer('q2', 's1', false, 2_000)
    store.saveAttempt(attempt(A1, 500))
    store.updateSettings({ displayName: 'Оля', theme: 'dark' })
    const guestSettingsAt = store.getState().settingsUpdatedAt

    // the account already has a newer q2 (from the laptop) and q3
    const fake = createFakeSupabase(U)
    fake.tables.card_states.set('q2', cardRow(card('q2', 9_000, { box: 3 }), fake.serverNow()))
    fake.tables.card_states.set('q3', cardRow(card('q3', 8_000), fake.serverNow()))
    fake.tables.profiles.set(U, { id: U, settings: { theme: 'light' }, settings_updated_at: 1, progress_reset_at: 0 })

    const engine = makeEngine(fake)
    await engine.start(U)

    expect(store.getProfile()).toBe(U)
    const s = store.getState()
    expect(Object.keys(s.cards).sort()).toEqual(['q1', 'q2', 'q3'])
    expect(s.cards.q2).toMatchObject({ box: 3, updatedAt: 9_000 }) // newer server copy wins
    expect(s.attempts.map((a) => a.id)).toEqual([A1])
    expect(s.settings).toMatchObject({ displayName: 'Оля', theme: 'dark' })

    // pushed to the server
    expect(fake.tables.card_states.get('q1')).toMatchObject({ updated_at: 1_000 })
    expect(fake.tables.card_states.get('q2')).toMatchObject({ box: 3, updated_at: 9_000 })
    expect(fake.tables.attempts.has(A1)).toBe(true)
    expect(fake.tables.profiles.get(U)).toMatchObject({ settings: { displayName: 'Оля', theme: 'dark' }, settings_updated_at: guestSettingsAt })

    // guest profile is empty now
    expect(memory.getItem('tp:progress:guest')).toBeNull()
    expect(store.hasData('guest')).toBe(false)
    expect(engine.getSnapshot().pending).toBe(0)
  })

  it('does nothing when the guest profile is empty', async () => {
    const fake = createFakeSupabase(U)
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(fake.calls.filter((c) => c.kind === 'rpc')).toEqual([])
  })
})

describe('reset progress', () => {
  it('deletes the progress server-side and a pull does not bring it back', async () => {
    const fake = createFakeSupabase(U)
    fake.tables.card_states.set('q1', cardRow(card('q1', 1_000), fake.serverNow()))
    fake.tables.card_states.set('q2', cardRow(card('q2', 2_000), fake.serverNow()))
    fake.tables.attempts.set('a1', attemptRow(attempt('44444444-4444-4444-8444-444444444444', 1_000), fake.serverNow()))
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(Object.keys(store.getState().cards)).toHaveLength(2)

    store.recordAnswer('q1', 's1', true) // queued, then wiped by the reset
    store.resetProgress()
    expect(engine.readOutbox(U)).toMatchObject({ cards: {}, attempts: {} })
    expect(engine.readOutbox(U).resetAt).toBeTypeOf('number')

    // pulling before the reset reached the server must not resurrect old rows
    expect(await engine.pull()).toBe(false)
    expect(store.getState().cards).toEqual({})

    // practice continues after the reset
    store.recordAnswer('q9', 's1', true, Date.now() + 10)

    fake.calls.length = 0
    await engine.syncNow()
    const rpcNames = fake.calls.filter((c) => c.kind === 'rpc').map((c) => c.name)
    expect(rpcNames).toEqual(['reset_progress', 'upsert_cards'])
    expect([...fake.tables.card_states.keys()]).toEqual(['q9'])
    expect(fake.tables.attempts.size).toBe(0)
    expect(Object.keys(store.getState().cards)).toEqual(['q9'])
    expect(store.getState().attempts).toEqual([])
    expect(engine.getSnapshot()).toMatchObject({ status: 'idle', pending: 0 })
  })

  it('applies a reset made on another device', async () => {
    const T = 50_000
    // this device still has old progress (and an unsent old card)
    memory.setItem(
      `tp:progress:${U}`,
      JSON.stringify({ ...emptyState(), cards: { qOld: card('qOld', T - 100) }, attempts: [attempt('55555555-5555-4555-8555-555555555555', T - 500)] }),
    )
    memory.setItem(outboxKey(U), JSON.stringify({ cards: { qOld: card('qOld', T - 100) }, attempts: {}, settings: null, resetAt: null }))

    // the laptop reset at T and then practised qNew
    const fake = createFakeSupabase(U)
    fake.tables.profiles.set(U, { id: U, settings: null, settings_updated_at: 0, progress_reset_at: T })
    fake.tables.card_states.set('qNew', cardRow(card('qNew', T + 100), fake.serverNow()))

    const engine = makeEngine(fake)
    await engine.start(U)

    expect(fake.tables.card_states.has('qOld')).toBe(false) // server ignored the stale push
    expect(Object.keys(store.getState().cards)).toEqual(['qNew'])
    expect(store.getState().attempts).toEqual([])
    expect(engine.getSnapshot().pending).toBe(0)
  })
})

describe('starred (⭐) and session config', () => {
  it('store.toggleStar flips the flag, bumps updatedAt and emits a cards change', () => {
    const changes: unknown[] = []
    const off = store.onLocalChange((c) => changes.push(c))
    store.toggleStar('q1', 's1', 5_000)
    expect(store.getState().cards.q1).toMatchObject({ starred: true, seen: 0, setId: 's1', updatedAt: 5_000 })
    store.recordAnswer('q1', 's1', true, 6_000)
    expect(store.getState().cards.q1).toMatchObject({ starred: true, seen: 1 }) // answering keeps the star
    store.toggleStar('q1', 's1', 6_000) // same ms as the last change: still strictly newer
    expect(store.getState().cards.q1).toMatchObject({ starred: false, updatedAt: 6_001 })
    off()
    expect(changes).toHaveLength(3)
    expect(changes[2]).toMatchObject({ type: 'cards', cards: [{ itemId: 'q1', starred: false }] })
  })

  it('pushes and pulls the star and the attempt config', async () => {
    const A = '44444444-4444-4444-8444-444444444444'
    const fake = createFakeSupabase(U)
    fake.tables.card_states.set('q9', { ...cardRow(card('q9', 50), fake.serverNow()), starred: true })
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(store.getState().cards.q9.starred).toBe(true)

    store.toggleStar('q1', 's1', Date.now())
    store.saveAttempt({ ...attempt(A, Date.now()), config: { minutes: 20, hints: false } })
    await engine.flush()
    const pushed = fake.calls.find((c) => c.name === 'upsert_cards')!.args!.cards as CardState[]
    expect(pushed[0]).toMatchObject({ itemId: 'q1', starred: true })
    expect(fake.tables.card_states.get('q1')).toMatchObject({ starred: true })
    expect(fake.tables.attempts.get(A)).toMatchObject({ config: { minutes: 20, hints: false } })

    // a card pushed without the field (older app) keeps the stored star
    await fake.client.rpc('upsert_cards', { cards: [card('q9', 60)] })
    expect(fake.tables.card_states.get('q9')).toMatchObject({ starred: true, updated_at: 60 })

    // fresh device: pull maps both back
    store.switchProfile('__other__')
    store.clearProfile(U)
    memory.clear()
    const engine2 = makeEngine(fake)
    engine.stop()
    await engine2.start(U)
    expect(store.getState().cards.q1.starred).toBe(true)
    expect(store.getState().attempts.find((a) => a.id === A)?.config).toEqual({ minutes: 20, hints: false })
    expect(store.getState().cards.q9.starred).toBe(true)
  })

  it('keeps syncing when migration 002 has not run (columns missing)', async () => {
    const A = '55555555-5555-4555-8555-555555555555'
    const fake = createFakeSupabase(U)
    fake.state.missingColumns = new Set(['card_states.starred', 'attempts.config'])
    fake.tables.card_states.set('q2', cardRow(card('q2', 70), fake.serverNow()))
    fake.tables.attempts.set(A, attemptRow(attempt(A, 80), fake.serverNow()))
    const engine = makeEngine(fake)
    await engine.start(U)
    expect(engine.getSnapshot()).toMatchObject({ status: 'idle', error: null })
    expect(store.getState().cards.q2).toBeDefined()
    expect(store.getState().cards.q2.starred).toBeUndefined()
    expect(store.getState().attempts.map((a) => a.id)).toContain(A)

    // later pulls go straight to the old columns
    fake.calls.length = 0
    await engine.pull()
    expect(fake.calls.filter((c) => c.kind === 'select' && c.name === 'card_states')).toHaveLength(1)
    expect(engine.getSnapshot().status).toBe('idle')
  })
})
