import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Alert, type AlertTone } from '../components/Alert'
import { PasswordField } from '../components/PasswordField'
import { LogoMark } from '../components/Logo'
import { Avatar } from '../components/ProfileMenu'
import { useAuth } from '../lib/auth'
import { routes } from '../lib/routes'

type View = 'signin' | 'signup' | 'reset'

interface Message {
  text: string
  tone: AlertTone
}

export function LoginPage() {
  const auth = useAuth()
  const [submitted, setSubmitted] = useState(false)

  if (!auth.configured) {
    return (
      <AuthFrame title="Акаунти ще не ввімкнені">
        <div className="card stack">
          <p className="muted">
            Зараз увесь прогрес зберігається на цьому пристрої — нічого не загубиться. Коли вхід запрацює, прогрес можна
            буде перенести в акаунт і бачити на всіх пристроях.
          </p>
          <Link to={routes.home()} className="btn btn-primary btn-block">
            Продовжити навчання
          </Link>
        </div>
      </AuthFrame>
    )
  }

  if (auth.status === 'loading') {
    return (
      <AuthFrame title="Хвилинку…">
        <p className="muted">Перевіряємо вхід.</p>
      </AuthFrame>
    )
  }

  // Signed in from this form (sign-up may sign in right away too) — go home.
  if (auth.status === 'signed-in' && submitted) return <Navigate to={routes.home()} replace />

  if (auth.status === 'signed-in' && auth.user) {
    return (
      <AuthFrame title="Ти вже увійшла 💜">
        <div className="card stack">
          <div className="pg-account">
            <Avatar name={auth.user.displayName || auth.user.email} size={48} />
            <div className="pg-account-info">
              <b>{auth.user.displayName || 'Мій профіль'}</b>
              <span className="muted small">{auth.user.email}</span>
            </div>
          </div>
          <Link to={routes.settings()} className="btn btn-soft btn-block">
            Профіль і синхронізація
          </Link>
          <Link to={routes.home()} className="btn btn-primary btn-block">
            На головну
          </Link>
        </div>
      </AuthFrame>
    )
  }

  return <AuthForms onSubmitted={() => setSubmitted(true)} />
}

function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pg pg-auth">
      <header className="pg-auth-hero">
        <LogoMark size={56} />
        <h1>{title}</h1>
      </header>
      {children}
    </div>
  )
}

function AuthForms({ onSubmitted }: { onSubmitted(): void }) {
  const { signIn, signUp, resetPassword } = useAuth()
  const [view, setView] = useState<View>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  const switchView = (next: View) => {
    setView(next)
    setMessage(null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    onSubmitted()
    const trimmed = email.trim()
    if (view === 'signin') {
      const err = await signIn(trimmed, password)
      if (err) setMessage({ text: err, tone: 'bad' })
    } else if (view === 'signup') {
      // null = signed in (LoginPage redirects). A text while still a guest is
      // usually "check your e-mail" — show it as info, not as an error.
      const text = await signUp(trimmed, password, name.trim())
      if (text) setMessage({ text, tone: 'info' })
    } else {
      const err = await resetPassword(trimmed)
      setMessage(err ? { text: err, tone: 'bad' } : { text: 'Перевірте пошту: там посилання для нового пароля.', tone: 'ok' })
    }
    setBusy(false)
  }

  const title = view === 'signup' ? 'Створити акаунт' : view === 'reset' ? 'Відновити пароль' : 'З поверненням!'
  const submitLabel = view === 'signup' ? 'Зареєструватися' : view === 'reset' ? 'Надіслати лист' : 'Увійти'

  return (
    <AuthFrame title={title}>
      <p className="muted pg-center">
        {view === 'reset'
          ? 'Вкажи пошту — надішлемо посилання, щоб задати новий пароль.'
          : 'Акаунт зберігає прогрес у хмарі, тож навчатися можна з будь-якого пристрою.'}
      </p>
      <div className="card">
        {view !== 'reset' && (
          <div className="pg-tabs" role="tablist" aria-label="Вхід або реєстрація">
            <button type="button" role="tab" aria-selected={view === 'signin'} onClick={() => switchView('signin')}>
              Вхід
            </button>
            <button type="button" role="tab" aria-selected={view === 'signup'} onClick={() => switchView('signup')}>
              Реєстрація
            </button>
          </div>
        )}
        <form className="stack" onSubmit={onSubmit}>
          {view === 'signup' && (
            <label className="pg-field">
              <span>Ім’я</span>
              <input
                className="input"
                autoComplete="given-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Як до тебе звертатися?"
              />
            </label>
          )}
          <label className="pg-field">
            <span>Пошта</span>
            <input
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          </label>
          {view !== 'reset' && (
            <PasswordField
              label="Пароль"
              value={password}
              onChange={setPassword}
              autoComplete={view === 'signup' ? 'new-password' : 'current-password'}
            />
          )}

          {message && <Alert {...message} />}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Зачекай…' : submitLabel}
          </button>
          {view === 'signin' && (
            <button type="button" className="pg-linkbtn" onClick={() => switchView('reset')}>
              Забули пароль?
            </button>
          )}
          {view === 'reset' && (
            <button type="button" className="pg-linkbtn" onClick={() => switchView('signin')}>
              Повернутися до входу
            </button>
          )}
        </form>
      </div>
    </AuthFrame>
  )
}
