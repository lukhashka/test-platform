import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// ─────────────────────────────────────────────────────────────
// Supabase client. null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
// are absent from the build: the app then runs guest-only.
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

/**
 * Supabase appends tokens to the redirect URL as a hash
 * (`/test-platform/#access_token=…&type=recovery`), which collides with
 * HashRouter (`#/route`). This runs once at module load — before the router
 * renders and before the Supabase client is created — reads the tokens and
 * replaces the hash with a real route, so HashRouter never sees them.
 * The tokens are then handed to supabase-js via auth.setSession() (see auth.tsx).
 */
function captureAuthRedirect(): AuthRedirect | null {
  if (typeof window === 'undefined') return null
  let hash = window.location.hash.replace(/^#/, '')
  // Tolerate "#/some/route#access_token=…" (redirect URL that already had a route).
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
  const route = type === 'recovery' && !error ? '#/settings?recovery=1' : '#/'
  window.history.replaceState(null, '', window.location.pathname + window.location.search + route)
  return { type, accessToken, refreshToken: p.get('refresh_token'), error }
}

export const authRedirect: AuthRedirect | null = captureAuthRedirect()

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // URL tokens are handled by captureAuthRedirect() above (HashRouter conflict).
          detectSessionInUrl: false,
          // Implicit flow: e-mail links carry tokens in the hash, so a recovery link
          // works even when opened in another browser/app than the one that asked for it.
          flowType: 'implicit',
          storageKey: 'tp:auth',
        },
      })
    : null

/** Where auth e-mails should send the user back: origin + Vite base path. */
export function appUrl(): string {
  return window.location.origin + import.meta.env.BASE_URL
}
