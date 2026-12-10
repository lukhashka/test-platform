import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Avatar } from '../../components/ProfileMenu'
import { SYNC_INFO } from '../../components/SyncIndicator'
import { relativeTime } from '../../components/format'
import { useDisplayName, useNow } from '../../components/hooks'
import { useAuth } from '../../lib/auth'
import { PasswordForm } from './PasswordForm'
import { routes } from '../../lib/routes'

export function AccountSection() {
  const auth = useAuth()

  if (!auth.configured) {
    return (
      <section className="card stack">
        <h2>Акаунт</h2>
        <p className="muted">
          Акаунти ще не ввімкнені. Прогрес зберігається на цьому пристрої — не забувай іноді робити резервну копію
          нижче.
        </p>
      </section>
    )
  }

  if (auth.status !== 'signed-in' || !auth.user) {
    return (
      <section className="card stack">
        <h2>Акаунт</h2>
        <p className="muted">Увійди, щоб прогрес зберігався в хмарі й був доступний на телефоні та комп’ютері.</p>
        <Link to={routes.login()} className="btn btn-primary">
          <Icon name="logIn" /> Увійти або зареєструватися
        </Link>
      </section>
    )
  }

  return <SignedIn />
}

function SignedIn() {
  const { user, sync, syncNow, signOut } = useAuth()
  const name = useDisplayName()
  const now = useNow(30_000)
  const [changing, setChanging] = useState(false)
  const info = SYNC_INFO[sync.status]

  return (
    <section className="card stack">
      <h2>Акаунт</h2>
      <div className="pg-account">
        <Avatar name={name || user?.email || ''} size={48} />
        <div className="pg-account-info">
          <b>{name || 'Мій профіль'}</b>
          <span className="muted small">{user?.email}</span>
        </div>
      </div>

      <div className="pg-setting">
        <span className={`row ui-sync-${info.tone}`}>
          <Icon name={info.icon} />
          <b>{info.label}</b>
        </span>
        <span className="muted small">
          {sync.lastSyncedAt ? `Остання синхронізація: ${relativeTime(sync.lastSyncedAt, now)}` : 'Ще не синхронізовано'}
          {sync.pending > 0 && ` · не надіслано змін: ${sync.pending}`}
        </span>
        {sync.error && <span className="small ui-sync-bad">{sync.error}</span>}
        <div className="row">
          <button
            type="button"
            className="btn btn-soft"
            disabled={sync.status === 'syncing'}
            onClick={() => void syncNow()}
          >
            <Icon name="sync" /> Синхронізувати зараз
          </button>
        </div>
      </div>

      <div className="pg-setting">
        {changing ? (
          <>
            <b>Змінити пароль</b>
            <PasswordForm onDone={() => setChanging(false)} />
            <button type="button" className="btn btn-ghost" onClick={() => setChanging(false)}>
              Скасувати
            </button>
          </>
        ) : (
          <div className="row">
            <button type="button" className="btn" onClick={() => setChanging(true)}>
              Змінити пароль
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void signOut()}>
              <Icon name="logOut" /> Вийти
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

/** Shown on top of the settings page after opening a password-recovery link. */
export function RecoveryCard() {
  const { cancelRecovery } = useAuth()
  return (
    <section className="card stack" aria-labelledby="recovery-title">
      <h2 id="recovery-title">Новий пароль</h2>
      <p className="muted">Придумай новий пароль для входу — і можна продовжувати навчання.</p>
      <PasswordForm />
      <button type="button" className="btn btn-ghost" onClick={cancelRecovery}>
        Не зараз
      </button>
    </section>
  )
}
