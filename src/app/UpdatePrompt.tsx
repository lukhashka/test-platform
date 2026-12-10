/// <reference types="vite-plugin-pwa/vanillajs" />
import { useEffect, useState, useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { whenIdle } from './idle'
import { activateWaitingWorker } from './sw'
import './install' // attaches the `beforeinstallprompt` listener as early as possible
import './pwa.css'

// ─────────────────────────────────────────────────────────────
// Service-worker registration (vite-plugin-pwa, registerType 'prompt').
//  • Registered once, after 'load' + idle, so precaching never competes with
//    the first paint.
//  • New deploy downloaded → toast "Доступна нова версія" + "Оновити":
//    the waiting worker takes over (skipWaiting) and the page reloads.
//    "Пізніше" hides it; it comes back on the next launch.
//  • First install finished → one-time toast "Можна користуватися без інтернету".
//  • Checks for a new version every hour and when the app comes back to
//    the foreground (an installed PWA can stay open for days).
// In `vite dev` the service worker is off and this renders nothing.
// ─────────────────────────────────────────────────────────────

const OFFLINE_SEEN_KEY = 'tp:offline-ready-seen'
const CHECK_EVERY_MS = 60 * 60 * 1000
const MIN_GAP_MS = 10 * 60 * 1000

interface PwaState {
  needRefresh: boolean
  offlineReady: boolean
}
let pwa: PwaState = { needRefresh: false, offlineReady: false }
const listeners = new Set<() => void>()
function setPwa(patch: Partial<PwaState>) {
  pwa = { ...pwa, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const getPwa = () => pwa

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null

function watchForUpdates(reg: ServiceWorkerRegistration) {
  let last = Date.now()
  const check = () => {
    if (!navigator.onLine || reg.installing) return
    last = Date.now()
    reg.update().catch(() => undefined)
  }
  setInterval(check, CHECK_EVERY_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - last > MIN_GAP_MS) check()
  })
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  whenIdle(() => {
    updateSW = registerSW({
      immediate: true, // we already waited for 'load' + idle
      onNeedRefresh: () => setPwa({ needRefresh: true }),
      onOfflineReady: () => setPwa({ offlineReady: true }),
      onRegisteredSW(_url, reg) {
        if (reg) watchForUpdates(reg)
      },
      onRegisterError(e: unknown) {
        console.warn('[pwa] service worker registration failed', e)
      },
    })
  }, 1000)
}

function offlineSeen(): boolean {
  try {
    return localStorage.getItem(OFFLINE_SEEN_KEY) === '1'
  } catch {
    return true
  }
}

export function UpdatePrompt() {
  const { needRefresh, offlineReady } = useSyncExternalStore(subscribe, getPwa, getPwa)
  const [updating, setUpdating] = useState(false)
  // Decided once per "offline ready" event, so marking it seen doesn't hide it at once.
  const [showOffline, setShowOffline] = useState(false)

  useEffect(() => {
    if (!offlineReady) return
    setPwa({ offlineReady: false })
    if (offlineSeen()) return
    try {
      localStorage.setItem(OFFLINE_SEEN_KEY, '1')
    } catch {
      // ignore
    }
    setShowOffline(true)
  }, [offlineReady])

  useEffect(() => {
    if (!showOffline) return
    const t = setTimeout(() => setShowOffline(false), 6000)
    return () => clearTimeout(t)
  }, [showOffline])

  const update = () => {
    setUpdating(true)
    // Activates the waiting worker; the page reloads once it takes control.
    void updateSW?.(true)
    // Safety net: never leave her stuck on the old version.
    setTimeout(() => {
      void activateWaitingWorker().finally(() => window.location.reload())
    }, 4000)
  }

  if (needRefresh) {
    return (
      <div className="pwa-toast" role="status" aria-live="polite">
        <span className="pwa-toast-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5l-1.9-4.6L5.5 9l4.6-1.4z" />
            <path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
          </svg>
        </span>
        <span className="pwa-toast-text">Доступна нова версія</span>
        <span className="pwa-toast-actions">
          {!updating && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPwa({ needRefresh: false })}>
              Пізніше
            </button>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={update} disabled={updating}>
            {updating ? 'Оновлюємо…' : 'Оновити'}
          </button>
        </span>
      </div>
    )
  }

  if (showOffline) {
    return (
      <div className="pwa-toast" role="status" aria-live="polite">
        <span className="pwa-toast-icon pwa-toast-icon-ok" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span className="pwa-toast-text">Можна користуватися без інтернету</span>
        <button type="button" className="pwa-toast-close" aria-label="Закрити" onClick={() => setShowOffline(false)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    )
  }

  return null
}
