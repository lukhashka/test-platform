// STUB — replaced by the backend agent with the real Supabase implementation.
// The exported API (AuthProvider, useAuth, AuthContextValue) is the contract
// the UI codes against; keep it stable.
import { createContext, useContext, type ReactNode } from 'react'

export type SyncStatus = 'disabled' | 'idle' | 'syncing' | 'error' | 'offline'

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
  sync: { status: SyncStatus; lastSyncedAt: number | null; error: string | null }
  /** Each returns null on success or a Ukrainian, user-facing error message. */
  signIn(email: string, password: string): Promise<string | null>
  signUp(email: string, password: string, displayName: string): Promise<string | null>
  resetPassword(email: string): Promise<string | null>
  signOut(): Promise<void>
  syncNow(): Promise<void>
}

const guest: AuthContextValue = {
  configured: false,
  status: 'guest',
  user: null,
  sync: { status: 'disabled', lastSyncedAt: null, error: null },
  signIn: async () => 'Вхід ще не налаштовано',
  signUp: async () => 'Реєстрацію ще не налаштовано',
  resetPassword: async () => 'Не налаштовано',
  signOut: async () => {},
  syncNow: async () => {},
}

const AuthContext = createContext<AuthContextValue>(guest)

export function AuthProvider({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={guest}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
