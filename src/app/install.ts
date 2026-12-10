import { useSyncExternalStore } from 'react'

// ─────────────────────────────────────────────────────────────
// "Встановити на телефон" helper.
//
//   const { canInstall, install, isIOS, isStandalone } = useInstallPrompt()
//
// • canInstall — Chrome/Edge/Samsung Internet (Android, desktop) offered an
//   install prompt: show an "Встановити" button that calls install().
// • install() — opens the browser's install dialog; resolves to
//   'accepted' | 'dismissed' | 'unavailable'.
// • isIOS — iPhone/iPad: no install prompt; show the manual steps instead
//   (Поділитися → На екран «Додому» → Додати) — see InstallCard.tsx.
// • isIOSSafari — iOS *and* Safari itself (not Chrome/Firefox/Edge for iOS, not
//   an in-app browser like Telegram/Instagram/Facebook webviews). Only Safari's
//   share sheet reliably offers "Add to Home Screen".
// • isStandalone — already running as the installed app: hide the helper.
//
// The `beforeinstallprompt` listener is attached at module load (this module
// is imported by UpdatePrompt, which main.tsx loads), because the event can
// fire before any page that shows the button is rendered.
// ─────────────────────────────────────────────────────────────

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

export interface InstallPromptState {
  canInstall: boolean
  install(): Promise<InstallOutcome>
  isIOS: boolean
  isIOSSafari: boolean
  isStandalone: boolean
}

const hasWindow = typeof window !== 'undefined'

function detectIOS(): boolean {
  if (!hasWindow) return false
  const ua = navigator.userAgent
  // iPadOS 13+ reports itself as a Mac; tell it apart by touch support.
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

/**
 * Safari on iOS. Other iOS browsers add a token (CriOS, FxiOS, EdgiOS, …);
 * in-app webviews (WKWebView) usually lack "Safari/" or add their own name.
 */
export function isIOSSafariUA(ua: string): boolean {
  return /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|Instagram|FBAN|FBAV|FB_IAB|Line\/|Telegram|MicroMessenger|Viber|Snapchat|TikTok|musical_ly/i.test(ua)
}

function detectStandalone(): boolean {
  if (!hasWindow) return false
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true
}

let deferred: BeforeInstallPromptEvent | null = null
let snapshot = { canInstall: false, isStandalone: detectStandalone() }
const isIOS = detectIOS()
const isIOSSafari = isIOS && isIOSSafariUA(navigator.userAgent)
const listeners = new Set<() => void>()

function update(patch: Partial<typeof snapshot>) {
  snapshot = { ...snapshot, ...patch }
  listeners.forEach((l) => l())
}

if (hasWindow) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // keep the mini-infobar away; the app shows its own button
    deferred = e as BeforeInstallPromptEvent
    update({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    update({ canInstall: false })
  })
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => {
    update({ isStandalone: detectStandalone() })
  })
}

async function install(): Promise<InstallOutcome> {
  const e = deferred
  if (!e) return 'unavailable'
  deferred = null // a prompt event can be used only once
  update({ canInstall: false })
  try {
    await e.prompt()
    const { outcome } = await e.userChoice
    return outcome
  } catch {
    return 'unavailable'
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const getSnapshot = () => snapshot

export function useInstallPrompt(): InstallPromptState {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return { canInstall: s.canInstall, install, isIOS, isIOSSafari, isStandalone: s.isStandalone }
}
