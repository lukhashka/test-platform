import { useEffect, useSyncExternalStore } from 'react'
import { useSettings } from './store'
import type { LightTheme, Settings } from '../types'

// Applies the theme to <html>:
//   data-theme = "light" | "dark"   (absent = follow the OS, see theme.css)
//   data-palette = LightTheme       (which day palette to use)
// The same values are mirrored to localStorage[THEME_STORAGE_KEY] so the
// inline boot script in index.html (<!-- theme-boot -->) can set them before
// the first paint. The themes agent owns this file and the palettes in theme.css.

export type ThemeMode = Settings['theme']

export const THEME_STORAGE_KEY = 'tp:theme'

export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

/** Day palettes in picker order, with their Ukrainian names. */
export const PALETTES: readonly { id: LightTheme; name: string }[] = [
  { id: 'lavender', name: 'Лаванда' },
  { id: 'rose', name: 'Півонія' },
  { id: 'mint', name: "М'ята" },
  { id: 'peach', name: 'Персик' },
  { id: 'sky', name: 'Небо' },
]

export const DARK_PALETTE_NAME = 'Ніч'

/** Settings synced from an older device may miss or carry an unknown value. */
export function normalizePalette(value: unknown): LightTheme {
  return PALETTES.some((p) => p.id === value) ? (value as LightTheme) : 'lavender'
}

export function normalizeMode(value: unknown): ThemeMode {
  return THEME_MODES.includes(value as ThemeMode) ? (value as ThemeMode) : 'system'
}

const darkQuery = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

function subscribeOsDark(onChange: () => void) {
  const mq = darkQuery()
  mq?.addEventListener('change', onChange)
  return () => mq?.removeEventListener('change', onChange)
}

/** True while the OS asks for a dark colour scheme. */
export function useOsPrefersDark(): boolean {
  return useSyncExternalStore(
    subscribeOsDark,
    () => darkQuery()?.matches ?? false,
    () => false,
  )
}

/** The mode actually shown right now: 'system' resolved against the OS. */
export function useResolvedMode(): 'light' | 'dark' {
  const mode = normalizeMode(useSettings().theme)
  const osDark = useOsPrefersDark()
  if (mode === 'system') return osDark ? 'dark' : 'light'
  return mode
}

/** Point the browser bar (theme-color) at the active --bg. */
function syncThemeColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  if (!bg) return
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  if (metas.length === 0) {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = bg
    document.head.appendChild(meta)
    return
  }
  // A <meta media=...> pair picks by the OS scheme, not by our mode: point both at --bg.
  metas.forEach((m) => (m.content = bg))
}

export function useApplyTheme() {
  const settings = useSettings()
  const theme = normalizeMode(settings.theme)
  const lightTheme = normalizePalette(settings.lightTheme)
  const osDark = useOsPrefersDark()

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
    root.dataset.palette = lightTheme
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ theme, lightTheme }))
    } catch {
      // storage unavailable: the boot script falls back to the defaults
    }
    syncThemeColor()
  }, [theme, lightTheme, osDark]) // osDark: re-sync the browser bar when the OS flips
}
