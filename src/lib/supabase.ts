import type { SupabaseClient } from '@supabase/supabase-js'
import { routes } from './routes'

// ─────────────────────────────────────────────────────────────
// Supabase client, loaded lazily. supabase-js is large (~50 kB gzip),
// so it lives in its own chunk and is fetched after the first paint:
// this module must NOT import '@supabase/supabase-js' at runtime
// (type-only imports are fine). Without VITE_SUPABASE_URL /
// VITE_SUPABASE_ANON_KEY in the build the app runs guest-only.
// ─────────────────────────────────────────────────────────────

/** What an auth e-mail link (sign-up confirmation, password recovery) put into the URL. */
export interface AuthRedirect {
  /** 'recovery' | 'signup' | 'magiclink' | 'email_change' | 'invite' | null */
  type: string | null
  accessToken: string | null
  refreshToken: string | null
  /** Error code from the link, e.g. 'otp_expired', or null. */
  error: string | null
}

/** BrowserRouter path (with the Vite base, e.g. '/test-platform/settings?recovery=1'). */
function appPath(route: string): string {
  return import.meta.env.BASE_URL + route.replace(/^\//, '')
}

/**
 * Supabase appends tokens to the redirect URL as a hash
 * (`/test-platform/#access_token=…&type=recovery`). This runs once at module
 * load — synchronously, before the router renders and long before the lazy
 * Supabase client exists — reads the tokens and replaces the URL with a real
 * route, so the router never sees them and they don't stay in the address bar.
 * The tokens are then handed to supabase-js via auth.setSession() (see auth.tsx).
 */
function captureAuthRedirect(): AuthRedirect | null {
  if (typeof window === 'undefined') return null
  let hash = window.location.hash.replace(/^#/, '')
  // Tolerate "#/some/route#access_token=…" (links sent while the app used HashRouter).
  if (hash.startsWith('/')) {
    const i = hash.indexOf('#')
    if (i < 0) return null
    hash = hash.slice(i + 1)
  }
  if (!hash) return null
  const p = new URLSearchParams(hash)
  const accessToken = p.get('access_token')
  const error = p.get('error_code') ?? p.get('error')
  if (!accessToken && !error) return null

  const type = p.get('type')
  const route = type === 'recovery' && !error ? routes.settings({ recovery: true }) : routes.home()
  window.history.replaceState(null, '', appPath(route))
  return { type, accessToken, refreshToken: p.get('refresh_token'), error }
}

export const authRedirect: AuthRedirect | null = captureAuthRedirect()

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Supabase URL/key present in the build (known synchronously, without loading supabase-js). */
export const supabaseConfigured = !!(url && anonKey)

let clientPromise: Promise<SupabaseClient | null> | null = null

/**
 * The Supabase client (created once), or null in a guest-only build.
 * The first call downloads the supabase-js chunk; if that fails (offline on
 * a first visit, …) the promise rejects and the next call tries again.
 */
export function loadSupabase(): Promise<SupabaseClient | null> {
  if (!url || !anonKey) return Promise.resolve(null)
  clientPromise ??= import('@supabase/supabase-js').then(
    ({ createClient }) =>
      createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // URL tokens are handled by captureAuthRedirect() above.
          detectSessionInUrl: false,
          // Implicit flow: e-mail links carry tokens in the hash, so a recovery link
          // works even when opened in another browser/app than the one that asked for it.
          flowType: 'implicit',
          storageKey: 'tp:auth',
        },
      }),
    (e: unknown) => {
      clientPromise = null
      throw e
    },
  )
  return clientPromise
}

/** Where auth e-mails should send the user back: origin + Vite base path. */
export function appUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL
}
