/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase Project URL, e.g. https://abcd.supabase.co. Absent → guest-only build. */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase anon (public) key. Public by design; access is limited by RLS. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
