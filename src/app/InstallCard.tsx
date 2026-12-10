import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useInstallPrompt } from './install'
import './install.css'

// ─────────────────────────────────────────────────────────────
// "Open the site from the home screen" card (Home: variant 'card',
// Profile: variant 'row').
//  • Running as the installed app, or "Не зараз" in the last 30 days → nothing.
//  • Android / desktop Chrome/Edge (beforeinstallprompt) → "Встановити застосунок"
//    opens the browser's own install dialog.
//  • iPhone/iPad Safari → "Встановити на iPhone" opens a bottom sheet with the
//    three Safari steps, drawn to match iOS 15+ (bottom address bar).
//  • iOS, other browser or in-app webview (Telegram, Instagram, Chrome for iOS…)
//    → "Відкрий сайт у Safari" + copy-link button.
//  • Any other browser without an install prompt → nothing.
// ─────────────────────────────────────────────────────────────

const DISMISS_KEY = 'tp:install-dismissed-at'
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Date.now() - at < DISMISS_MS
  } catch {
    return false
  }
}

const homeUrl = () => window.location.origin + import.meta.env.BASE_URL

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older iOS / webviews without the async clipboard API.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

type Mode = 'prompt' | 'ios' | 'ios-other'

export function InstallCard({ variant = 'card' }: { variant?: 'card' | 'row' }) {
  const { canInstall, install, isIOS, isIOSSafari, isStandalone } = useInstallPrompt()
  const [hidden, setHidden] = useState(dismissedRecently)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  // iOS never fires beforeinstallprompt, so the platform check comes first.
  const mode: Mode | null = isIOS ? (isIOSSafari ? 'ios' : 'ios-other') : canInstall ? 'prompt' : null
  if (isStandalone || hidden || !mode) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // ignore: hidden for this visit anyway
    }
    setHidden(true)
  }

  const copy = async () => {
    if (await copyText(homeUrl())) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  const title = mode === 'ios-other' ? 'Відкрий сайт у Safari' : 'Тренажер на екрані «Додому»'
  const text =
    mode === 'ios-other'
      ? 'Цей браузер не вміє додавати сайти на екран «Додому». Скопіюй посилання й відкрий його в Safari.'
      : 'Відкривай одним дотиком, як звичайний застосунок, — і навіть без інтернету.'

  const primary =
    mode === 'prompt' ? (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void install()}>
        Встановити застосунок
      </button>
    ) : mode === 'ios' ? (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setSheetOpen(true)}>
        Встановити на iPhone
      </button>
    ) : (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void copy()} aria-live="polite">
        {copied ? 'Скопійовано ✓' : 'Скопіювати посилання'}
      </button>
    )

  return (
    <>
      {variant === 'row' ? (
        <section className="card inst-row" aria-label="Встановлення застосунку">
          <AppTile />
          <div className="inst-body">
            <b>{title}</b>
            <span className="muted small">{text}</span>
            <div className="inst-actions">
              {primary}
              <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>
                Не зараз
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="card inst-card" aria-labelledby="inst-card-title">
          <div className="inst-card-top">
            <AppTile />
            <div className="inst-body">
              <h2 id="inst-card-title">{title}</h2>
              <p>{text}</p>
            </div>
          </div>
          <div className="inst-actions">
            {primary}
            <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>
              Не зараз
            </button>
          </div>
        </section>
      )}
      {mode === 'ios' && <IOSSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />}
    </>
  )
}

function AppTile() {
  return (
    <svg className="inst-tile" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="inst-tile-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="inst-stop-a" />
          <stop offset="1" className="inst-stop-b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#inst-tile-g)" />
      <path d="M19 33l9 9 17-19" fill="none" className="inst-tile-check" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ── iOS bottom sheet ─────────────────────────────────────────

function IOSSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="inst-sheet"
      aria-labelledby="inst-sheet-title"
      onClose={onClose}
      onCancel={onClose}
      // Tap on the dimmed backdrop (the <dialog> itself, outside the panel) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="inst-sheet-panel">
        <div className="inst-sheet-grabber" aria-hidden="true" />
        <div className="inst-sheet-head">
          <h2 id="inst-sheet-title">Встановити на iPhone</h2>
          <button type="button" className="inst-sheet-close" aria-label="Закрити" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <p className="muted small inst-sheet-lead">Три кроки в Safari — і тренажер відкриватиметься з екрана «Додому», як застосунок.</p>

        <ol className="inst-steps">
          <Step n={1} art={<ArtSafariBar />}>
            Натисни кнопку <b>«Поділитися»</b> <ShareGlyph /> на нижній панелі Safari.
            <span className="inst-hint">
              Панелі не видно? Торкнись нижнього краю екрана або прокрути сторінку трохи вгору. Якщо сайт відкрився з
              Telegram, спершу вибери «Відкрити в Safari».
            </span>
          </Step>
          <Step n={2} art={<ArtShareSheet />}>
            Прокрути список дій донизу й вибери <b>«На екран „Додому“»</b>.
            <span className="inst-hint">Якщо iPhone англійською — «Add to Home Screen».</span>
          </Step>
          <Step n={3} art={<ArtAddScreen />}>
            Натисни <b>«Додати»</b> у правому верхньому куті. Готово — шукай іконку «Тренажер» на екрані «Додому».
          </Step>
        </ol>

        <div className="inst-note">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
          </svg>
          <span>
            На iPhone застосунок з екрана «Додому» має окреме сховище, не спільне з Safari. Тож відкрий його й один раз{' '}
            <b>увійди в акаунт</b> усередині — прогрес синхронізується автоматично.
          </span>
        </div>

        <button type="button" className="btn btn-primary btn-block" onClick={onClose}>
          Зрозуміло
        </button>
      </div>
    </dialog>
  )
}

function Step({ n, art, children }: { n: number; art: ReactNode; children: ReactNode }) {
  return (
    <li className="inst-step">
      <div className="inst-step-text">
        <span className="inst-step-n" aria-hidden="true">
          {n}
        </span>
        <span>{children}</span>
      </div>
      <div className="inst-art" aria-hidden="true">
        {art}
      </div>
    </li>
  )
}

/** iOS share icon: a box open at the top with an arrow pointing up. */
function ShareGlyph() {
  return (
    <svg className="inst-glyph" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="(іконка: квадрат зі стрілкою вгору)">
      <path d="M8.5 9H7a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17 9h-1.5" />
      <path d="M12 14V3M8.5 6.5L12 3l3.5 3.5" />
    </svg>
  )
}

// ── Illustrations (iOS 15+ Safari, drawn with theme tokens via CSS classes) ──

/** Step 1: Safari's bottom bar — address field, then ‹ › [Share] [Bookmarks] [Tabs]; Share is highlighted. */
function ArtSafariBar() {
  return (
    <svg viewBox="0 0 300 104" className="inst-svg">
      <rect x="0.5" y="0.5" width="299" height="103" rx="14" className="a-panel" />
      {/* address field */}
      <rect x="16" y="10" width="268" height="34" rx="10" className="a-field" />
      <text x="150" y="32" textAnchor="middle" className="a-url">
        lukhashka.github.io
      </text>
      {/* toolbar */}
      <g className="a-ink" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M38 64l-8 9 8 9" />
        <path d="M86 64l8 9-8 9" className="a-dim" />
        {/* bookmarks (open book) */}
        <path d="M200 65c-4-2.5-9-3-14-2v18c5-1 10-.5 14 2 4-2.5 9-3 14-2V63c-5-1-10-.5-14 2zM200 65v18" />
        {/* tabs (two squares) */}
        <rect x="250" y="66" width="14" height="14" rx="3" />
        <path d="M254 62h11a3 3 0 0 1 3 3v11" />
      </g>
      {/* share — highlighted */}
      <circle cx="150" cy="73" r="20" className="a-ring" />
      <g className="a-accent" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M145 69h-2.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h15a2 2 0 0 0 2-2V71a2 2 0 0 0-2-2H155" />
        <path d="M150 76V60M145.5 64.5L150 60l4.5 4.5" />
      </g>
    </svg>
  )
}

/** Step 2: the share sheet's action list; "На екран «Додому»" (plus-in-square) is highlighted. */
function ArtShareSheet() {
  return (
    <svg viewBox="0 0 300 120" className="inst-svg">
      <rect x="0.5" y="0.5" width="299" height="119" rx="14" className="a-panel" />
      <rect x="12" y="10" width="276" height="100" rx="11" className="a-field" />
      {/* row 1: Copy */}
      <text x="26" y="34" className="a-label">
        Скопіювати
      </text>
      <g className="a-ink" fill="none" strokeWidth="1.8" strokeLinejoin="round">
        <rect x="258" y="20" width="12" height="14" rx="2.5" />
        <path d="M254 30v-12a2.5 2.5 0 0 1 2.5-2.5H265" strokeLinecap="round" />
      </g>
      <line x1="26" y1="43" x2="288" y2="43" className="a-sep" />
      {/* row 2: Add to Home Screen — highlighted */}
      <rect x="16" y="46" width="268" height="30" rx="8" className="a-hl" />
      <text x="26" y="66" className="a-label a-strong">
        На екран «Додому»
      </text>
      <g className="a-accent" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="254" y="51" width="20" height="20" rx="5" />
        <path d="M264 56v10M259 61h10" />
      </g>
      <line x1="26" y1="79" x2="288" y2="79" className="a-sep" />
      {/* row 3: Bookmark */}
      <text x="26" y="100" className="a-label">
        Додати закладку
      </text>
      <g className="a-ink" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M264 88c-3-2-7-2.4-10-1.6v13.2c3-.8 7-.4 10 1.6 3-2 7-2.4 10-1.6V86.4c-3-.8-7-.4-10 1.6zM264 88v13" />
      </g>
    </svg>
  )
}

/** Step 3: the "Add to Home Screen" screen — Скасувати … Додати (highlighted), with the app tile. */
function ArtAddScreen() {
  return (
    <svg viewBox="0 0 300 112" className="inst-svg">
      <rect x="0.5" y="0.5" width="299" height="111" rx="14" className="a-panel" />
      <text x="18" y="30" className="a-label a-accent-text">
        Скасувати
      </text>
      <text x="152" y="30" textAnchor="middle" className="a-label a-strong">
        Додати на екран
      </text>
      <rect x="226" y="11" width="66" height="28" rx="14" className="a-ring" />
      <text x="259" y="30" textAnchor="middle" className="a-label a-strong a-accent-text">
        Додати
      </text>
      <rect x="12" y="48" width="276" height="54" rx="11" className="a-field" />
      <defs>
        <linearGradient id="inst-art-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="inst-stop-a" />
          <stop offset="1" className="inst-stop-b" />
        </linearGradient>
      </defs>
      <rect x="22" y="56" width="38" height="38" rx="9" fill="url(#inst-art-g)" />
      <path d="M33 76l5 5 10-11" fill="none" className="inst-tile-check" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <text x="72" y="72" className="a-label a-strong">
        Тренажер
      </text>
      <text x="72" y="89" className="a-small">
        lukhashka.github.io
      </text>
    </svg>
  )
}
