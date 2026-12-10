// Auth + sync wiring (Supabase). The exported API (AuthProvider, useAuth,
// AuthContextValue) is the contract the UI codes against; keep it stable.
//
// • configured=false (no VITE_SUPABASE_* in the build) → guest-only, sync 'disabled'.
// • Signed in → store profile = user id, the sync engine runs (src/lib/sync.ts).
// • Signed out → store profile = 'guest'.
// • E-mail links (confirmation, password recovery) are captured before the
//   router renders (src/lib/supabase.ts) and turned into a session here.
// • supabase-js is loaded lazily (own chunk, see supabase.ts): nothing here
//   imports it at runtime. The client and the sync engine are created when the
//   chunk arrives — never before the first paint (see sessionToRestore below);
//   until then sync reads 'disabled'.
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { afterFirstPaint, whenIdle } from '../app/idle'
import { store } from './store'
import { appUrl, authRedirect, loadSupabase, supabaseConfigured } from './supabase'
import { DISABLED_SNAPSHOT, GUEST_PROFILE, createSyncEngine, type SyncEngine, type SyncSnapshot, type SyncStatus } from './sync'

export type { SyncStatus }

export interface AuthUser {
  id: string
  email: string
  displayName: string
}

export interface AuthContextValue {
  /** Supabase URL/key present in the build. If false, the app is guest-only. */
  configured: boolean
  status: 'loading' | 'guest' | 'signed-in'
  user: AuthUser | null
  /** `pending` = local changes not yet on the server. */
  sync: { status: SyncStatus; lastSyncedAt: number | null; error: string | null; pending: number }
  /** Each returns null on success or a Ukrainian, user-facing error message. */
  signIn(email: string, password: string): Promise<string | null>
  /**
   * null = signed up and signed in. A string = show it to the user: either an
   * error, or (when e-mail confirmation is on) "check your e-mail" — check
   * `status === 'signed-in'` afterwards to tell them apart.
   */
  signUp(email: string, password: string, displayName: string): Promise<string | null>
  /** Sends a password-recovery e-mail; its link opens routes.settings({ recovery: true }) with `recovery` = true. */
  resetPassword(email: string): Promise<string | null>
  signOut(): Promise<void>
  syncNow(): Promise<void>
  /**
   * True after opening a password-recovery link: the user is signed in with
   * a temporary session and should be shown a "new password" form.
   */
  recovery: boolean
  /** Set a new password (recovery form, or a normal "change password"). Clears `recovery` on success. */
  updatePassword(newPassword: string): Promise<string | null>
  /** Hide the recovery form without changing the password. */
  cancelRecovery(): void
  /**
   * One-off Ukrainian message from an e-mail link, e.g. "Пошту підтверджено"
   * or "Посилання застаріло". Show it once (toast/banner), then clearNotice().
   */
  notice: string | null
  clearNotice(): void
}

// ── Module-level singletons (StrictMode-safe: effects may run twice) ─────

let syncEngine: SyncEngine | null = null
const syncListeners = new Set<() => void>()
const emitSync = () => syncListeners.forEach((l) => l())

let clientReady: Promise<SupabaseClient | null> | null = null

/**
 * The Supabase client; creates the sync engine alongside it (once).
 * null in a guest-only build. Rejects if the chunk can't be downloaded
 * (offline on a first visit); a later call retries.
 */
function getClient(): Promise<SupabaseClient | null> {
  clientReady ??= loadSupabase().then(
    (client) => {
      if (client && !syncEngine) {
        syncEngine = createSyncEngine({ client, store })
        syncEngine.subscribe(emitSync)
        emitSync()
      }
      return client
    },
    (e: unknown) => {
      clientReady = null
      throw e
    },
  )
  return clientReady
}

interface AuthState {
  status: AuthContextValue['status']
  user: AuthUser | null
  recovery: boolean
  notice: string | null
}

/**
 * Supabase has work to do at startup: an e-mail link to consume or a stored
 * session to restore → status starts 'loading' and supabase-js is fetched right
 * after the first paint. Otherwise (a guest) the app starts as 'guest' at once and
 * supabase-js is fetched when the browser is idle (ready for "Увійти").
 */
const sessionToRestore = supabaseConfigured && (authRedirect !== null || storedUser() !== null)

let authState: AuthState = { status: sessionToRestore ? 'loading' : 'guest', user: null, recovery: false, notice: null }
const authListeners = new Set<() => void>()

function setAuth(patch: Partial<AuthState>) {
  authState = { ...authState, ...patch }
  authListeners.forEach((l) => l())
}
const subscribeAuth = (l: () => void) => {
  authListeners.add(l)
  return () => {
    authListeners.delete(l)
  }
}
const getAuth = () => authState
const subscribeSync = (l: () => void) => {
  syncListeners.add(l)
  return () => {
    syncListeners.delete(l)
  }
}
const getSync = (): SyncSnapshot => (syncEngine ? syncEngine.getSnapshot() : DISABLED_SNAPSHOT)

const NOT_CONFIGURED = 'Вхід не налаштовано: сайт працює лише в гостьовому режимі.'
const NETWORK = 'Немає з’єднання з інтернетом. Перевірте мережу й спробуйте ще раз.'

function metaName(u: User): string {
  const v: unknown = u.user_metadata?.display_name
  return typeof v === 'string' ? v.trim() : ''
}

function toAuthUser(u: User): AuthUser {
  const email = u.email ?? ''
  const fromSettings = store.getProfile() === u.id ? store.getState().settings.displayName : ''
  return { id: u.id, email, displayName: metaName(u) || fromSettings || email.split('@')[0] }
}

/** Switch app state to a signed-in user (or to guest for null). Idempotent. */
function applyUser(u: User | null) {
  const engine = syncEngine
  if (!engine) return
  if (!u) {
    if (engine.getUserId()) engine.stop()
    store.switchProfile(GUEST_PROFILE)
    if (authState.status !== 'guest' || authState.user) setAuth({ status: 'guest', user: null, recovery: false })
    return
  }
  const first = engine.getUserId() !== u.id
  const started = engine.start(u.id) // switches the store profile synchronously
  setAuth({ status: 'signed-in', user: toAuthUser(u) })
  if (first) {
    void started.then(() => {
      // Fill settings.displayName from sign-up metadata once the server state is in
      // (only after a successful sync, so defaults never overwrite real settings).
      const name = metaName(u)
      if (engine.getUserId() === u.id && engine.getSnapshot().status === 'idle' && name && !store.getState().settings.displayName) {
        store.updateSettings({ displayName: name })
      }
    })
  }
}

/** Session stored by supabase-js (used when offline and the access token has expired). */
function storedUser(): User | null {
  try {
    const raw = localStorage.getItem('tp:auth')
    const user = raw ? (JSON.parse(raw) as { user?: User }).user : undefined
    return user?.id ? user : null
  } catch {
    return null
  }
}

let bootPromise: Promise<void> | null = null

/** Runs once: consume an e-mail link (if any), restore the session. */
function boot(client: SupabaseClient): Promise<void> {
  bootPromise ??= (async () => {
    const r = authRedirect
    if (r?.error) {
      setAuth({ notice: linkErrorMessage(r.error) })
    } else if (r?.accessToken && r.refreshToken) {
      const { data, error } = await client.auth.setSession({ access_token: r.accessToken, refresh_token: r.refreshToken })
      if (error || !data.session) {
        setAuth({ notice: error && isNetworkError(error) ? NETWORK : 'Посилання з листа недійсне або вже використане. Спробуйте ще раз.' })
      } else if (r.type === 'recovery') {
        setAuth({ recovery: true })
      } else if (r.type === 'signup' || r.type === 'email' || r.type === 'invite') {
        setAuth({ notice: 'Пошту підтверджено — ви увійшли в акаунт.' })
      } else if (r.type === 'email_change') {
        setAuth({ notice: 'Адресу пошти змінено.' })
      }
    }
    const { data, error } = await client.auth.getSession()
    let user = data.session?.user ?? null
    // Offline with an expired access token: stay signed in (local-first); sync resumes when online.
    if (!user && error && isNetworkError(error)) user = storedUser()
    applyUser(user)
  })().catch((e: unknown) => {
    console.warn('[auth] session restore failed', e)
    applyUser(null)
  })
  return bootPromise
}

// ── Error messages ───────────────────────────────────────────

interface ErrorLike {
  message?: string
  status?: number
  code?: string
  name?: string
}

function isNetworkError(e: ErrorLike): boolean {
  return (
    e.name === 'AuthRetryableFetchError' || // = supabase-js isAuthRetryableFetchError(), without importing it
    e.status === 0 ||
    /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(e.message ?? '')
  )
}

function authErrorMessage(e: ErrorLike): string {
  if (isNetworkError(e)) return NETWORK
  const msg = e.message ?? ''
  const min = /at least (\d+)/i.exec(msg)?.[1]
  const exists = 'Ця пошта вже зареєстрована. Увійдіть або відновіть пароль.'
  const notConfirmed = 'Пошту ще не підтверджено. Відкрийте лист, який ми надіслали, і натисніть посилання.'
  const badEmail = 'Перевірте адресу пошти — схоже, вона неправильна.'
  switch (e.code) {
    case 'invalid_credentials':
      return 'Неправильна пошта або пароль.'
    case 'user_already_exists':
    case 'email_exists':
      return exists
    case 'weak_password':
      return `Пароль надто простий. Потрібно щонайменше ${min ?? 6} символів${min ? '' : ' (краще 8+ з цифрами)'}.`
    case 'email_not_confirmed':
      return notConfirmed
    case 'email_address_invalid':
    case 'email_address_not_authorized':
      return badEmail
    case 'validation_failed':
      return /email/i.test(msg) ? badEmail : 'Перевірте введені дані.'
    case 'over_email_send_rate_limit':
      return 'Забагато листів за короткий час. Спробуйте пізніше (приблизно за годину).'
    case 'over_request_rate_limit':
      return 'Забагато спроб. Зачекайте хвилину й спробуйте знову.'
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'Реєстрацію на сайті вимкнено.'
    case 'same_password':
      return 'Новий пароль має відрізнятися від старого.'
    case 'user_not_found':
      return 'Користувача з такою поштою не знайдено.'
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'reauthentication_needed':
      return 'Сесія завершилась. Увійдіть знову.'
    case 'otp_expired':
      return 'Посилання застаріло. Надішліть новий лист.'
  }
  if (/invalid login credentials/i.test(msg)) return 'Неправильна пошта або пароль.'
  if (/already (registered|exists)/i.test(msg)) return exists
  if (/password should/i.test(msg)) return `Пароль надто простий. Потрібно щонайменше ${min ?? 6} символів.`
  if (/email not confirmed/i.test(msg)) return notConfirmed
  if (/rate limit/i.test(msg)) return 'Забагато спроб. Спробуйте трохи пізніше.'
  return `Не вдалося виконати дію${msg ? `: ${msg}` : '.'}`
}

function linkErrorMessage(code: string): string {
  if (code === 'otp_expired') return 'Посилання з листа застаріло або вже використане. Надішліть новий лист.'
  return 'Посилання з листа недійсне. Спробуйте ще раз.'
}

// ── Actions (stable, module-level) ───────────────────────────

async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabaseConfigured) return NOT_CONFIGURED
  if (!email.trim() || !password) return 'Введіть пошту й пароль.'
  try {
    const supabase = await getClient()
    if (!supabase) return NOT_CONFIGURED
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return authErrorMessage(error)
    applyUser(data.user) // doesn't wait for the first sync
    return null
  } catch (e) {
    return authErrorMessage(e as ErrorLike)
  }
}

async function signUp(email: string, password: string, displayName: string): Promise<string | null> {
  if (!supabaseConfigured) return NOT_CONFIGURED
  const mail = email.trim()
  const name = displayName.trim()
  if (!mail || !password) return 'Введіть пошту й пароль.'
  try {
    const supabase = await getClient()
    if (!supabase) return NOT_CONFIGURED
    const { data, error } = await supabase.auth.signUp({
      email: mail,
      password,
      options: { data: { display_name: name }, emailRedirectTo: appUrl() },
    })
    if (error) return authErrorMessage(error)
    // With e-mail confirmation on, an existing address returns a fake user with no identities.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return authErrorMessage({ code: 'user_already_exists' })
    if (!data.session) {
      // Keep the name in the guest profile; it migrates into the account on first sign-in.
      if (name && store.getProfile() === GUEST_PROFILE) store.updateSettings({ displayName: name })
      return `Майже готово! Ми надіслали лист на ${mail}. Відкрийте посилання з листа, щоб підтвердити пошту, — після цього ви одразу увійдете.`
    }
    applyUser(data.session.user)
    if (name) store.updateSettings({ displayName: name }) // now on the user's profile → synced
    return null
  } catch (e) {
    return authErrorMessage(e as ErrorLike)
  }
}

async function resetPassword(email: string): Promise<string | null> {
  if (!supabaseConfigured) return NOT_CONFIGURED
  if (!email.trim()) return 'Введіть пошту.'
  try {
    const supabase = await getClient()
    if (!supabase) return NOT_CONFIGURED
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() })
    return error ? authErrorMessage(error) : null
  } catch (e) {
    return authErrorMessage(e as ErrorLike)
  }
}

async function updatePassword(newPassword: string): Promise<string | null> {
  if (!supabaseConfigured) return NOT_CONFIGURED
  if (!newPassword) return 'Введіть новий пароль.'
  try {
    const supabase = await getClient()
    if (!supabase) return NOT_CONFIGURED
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return authErrorMessage(error)
    setAuth({ recovery: false })
    return null
  } catch (e) {
    return authErrorMessage(e as ErrorLike)
  }
}

async function signOut(): Promise<void> {
  const supabase = await getClient().catch(() => null)
  const engine = syncEngine
  if (!supabase || !engine) return
  // Best effort: push pending changes (they also stay in the outbox for the next sign-in).
  await Promise.race([engine.flush(), new Promise((r) => setTimeout(r, 3000))]).catch(() => undefined)
  applyUser(null)
  try {
    // 'local': sign out this device only (the other device stays signed in).
    await supabase.auth.signOut({ scope: 'local' })
  } catch {
    // offline: the local session is removed anyway
  }
}

async function syncNow(): Promise<void> {
  await syncEngine?.syncNow()
}

const cancelRecovery = () => setAuth({ recovery: false })
const clearNotice = () => setAuth({ notice: null })

// ── React ────────────────────────────────────────────────────

const guestValue: AuthContextValue = {
  configured: false,
  status: 'guest',
  user: null,
  sync: { status: 'disabled', lastSyncedAt: null, error: null, pending: 0 },
  signIn,
  signUp,
  resetPassword,
  signOut,
  syncNow,
  recovery: false,
  updatePassword,
  cancelRecovery,
  notice: null,
  clearNotice,
}

const AuthContext = createContext<AuthContextValue>(guestValue)

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useSyncExternalStore(subscribeAuth, getAuth, getAuth)
  const sync = useSyncExternalStore(subscribeSync, getSync, getSync)

  useEffect(() => {
    if (!supabaseConfigured) return
    let ready = false
    let active = true
    let unsubscribe = () => {}

    const onClient = (client: SupabaseClient | null) => {
      if (!client || !active) return
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') setAuth({ recovery: true })
        if (!ready || event === 'INITIAL_SESSION') return
        // Don't call Supabase inside this callback (it holds the auth lock): defer.
        setTimeout(() => {
          if (!active) return
          if (session?.user) applyUser(session.user)
          else if (event === 'SIGNED_OUT') applyUser(null)
        }, 0)
      })
      unsubscribe = () => data.subscription.unsubscribe()
      void boot(client).then(() => {
        ready = true
      })
    }
    // supabase-js chunk failed to download (offline on a very first visit; later
    // visits get it from the service-worker precache): run as guest — progress made
    // meanwhile migrates into the account on sign-in — and retry once back online.
    const attempt = () => {
      getClient().then(onClient, (e: unknown) => {
        if (!active) return
        console.warn('[auth] could not load Supabase', e)
        if (authState.status === 'loading') setAuth({ status: 'guest' })
        window.addEventListener('online', attempt, { once: true })
      })
    }
    // Never before the first paint (see sessionToRestore).
    const cancelStart = sessionToRestore ? afterFirstPaint(attempt) : whenIdle(attempt, 1500)

    return () => {
      active = false
      cancelStart()
      window.removeEventListener('online', attempt)
      unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      ...guestValue,
      configured: supabaseConfigured,
      status: auth.status,
      user: auth.user,
      recovery: auth.recovery,
      notice: auth.notice,
      sync: { status: sync.status, lastSyncedAt: sync.lastSyncedAt, error: sync.error, pending: sync.pending },
    }),
    [auth, sync],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
