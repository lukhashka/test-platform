import { useEffect } from 'react'
import { useSettings } from './store'

// Applies the theme to <html>:
//   data-theme = "light" | "dark"   (absent = follow the OS, see theme.css)
//   data-palette = LightTheme       (which light palette to use)
// The themes agent owns this file and the palettes in theme.css.
export function useApplyTheme() {
  const { theme, lightTheme } = useSettings()
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
    root.dataset.palette = lightTheme
  }, [theme, lightTheme])
}
