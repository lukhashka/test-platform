import { Component, type ErrorInfo, type ReactNode } from 'react'
import { activateWaitingWorker, isChunkLoadError, reloadForNewVersion } from './sw'
import './pwa.css'

// ─────────────────────────────────────────────────────────────
// Last-resort error screen: a friendly Ukrainian message + "Оновити сторінку".
// Progress is never lost here — the store writes to localStorage on every change.
// A chunk-load error (a JS file of the previous deploy is gone) triggers one
// automatic reload to pick up the new version (see reloadForNewVersion).
// ─────────────────────────────────────────────────────────────

// Vite fires this when a dynamic import()/preload fails. Reload once to get the
// new deploy; preventDefault() keeps the error from also reaching the boundary.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewVersion()) e.preventDefault()
  })
}

interface State {
  error: Error | null
  reloading: boolean
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, reloading: false }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[app] crashed', error, info.componentStack)
    if (isChunkLoadError(error) && reloadForNewVersion()) this.setState({ reloading: true })
  }

  private reload = () => {
    this.setState({ reloading: true })
    void activateWaitingWorker().finally(() => window.location.reload())
  }

  render() {
    const { error, reloading } = this.state
    if (!error) return this.props.children

    const newVersion = isChunkLoadError(error)
    return (
      <div className="app-crash" role="alert">
        <div className="app-crash-card">
          <svg className="app-crash-mark" viewBox="0 0 64 64" aria-hidden="true">
            <defs>
              <linearGradient id="app-crash-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#8b6cf0" />
                <stop offset="1" stopColor="#f29cc0" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="16" fill="url(#app-crash-g)" />
            <path d="M32 18v17" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
            <circle cx="32" cy="45" r="3.6" fill="#fff" />
          </svg>
          {reloading ? (
            <>
              <h1>Оновлюємо сторінку…</h1>
              <p>{newVersion ? 'Вийшла нова версія тренажера — завантажуємо її.' : 'Секундочку.'}</p>
            </>
          ) : (
            <>
              <h1>{newVersion ? 'Вийшла нова версія' : 'Щось пішло не так'}</h1>
              <p>
                {newVersion
                  ? 'Частину сторінки не вдалося завантажити. Перевірте інтернет і оновіть сторінку.'
                  : 'Сталася неочікувана помилка. Ваш прогрес не втрачено — він зберігається на цьому пристрої. Оновіть сторінку, щоб продовжити.'}
              </p>
              <div className="app-crash-actions">
                <button type="button" className="btn btn-primary" onClick={this.reload}>
                  Оновити сторінку
                </button>
                <a className="btn btn-ghost" href={import.meta.env.BASE_URL}>
                  На головну
                </a>
              </div>
              <details className="app-crash-details">
                <summary>Технічні деталі</summary>
                <code>{error.message || error.name}</code>
              </details>
            </>
          )}
        </div>
      </div>
    )
  }
}
