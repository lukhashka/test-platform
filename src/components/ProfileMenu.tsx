import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useDisplayName } from './hooks'
import { Icon } from './Icon'
import { routes } from '../lib/routes'

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const letter = name.trim().charAt(0).toUpperCase()
  return (
    <span className="ui-avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {letter || <Icon name="user" size={size * 0.5} />}
    </span>
  )
}

/** Avatar button with a small dropdown (profile, stats, sign in/out). */
export function ProfileMenu() {
  const { status, user, configured, signOut } = useAuth()
  const name = useDisplayName()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const signedIn = status === 'signed-in'
  return (
    <div className="ui-profile" ref={rootRef}>
      <button
        type="button"
        className="ui-profile-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Меню профілю"
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={name} />
      </button>
      {open && (
        <div className="ui-menu" id={menuId} role="menu">
          <div className="ui-menu-head">
            <b>{name || (signedIn ? 'Мій профіль' : 'Гість')}</b>
            <span className="muted small">{signedIn ? user?.email : 'Прогрес на цьому пристрої'}</span>
          </div>
          <Link role="menuitem" to={routes.settings()} className="ui-menu-item">
            <Icon name="user" /> Профіль і налаштування
          </Link>
          <Link role="menuitem" to={routes.stats()} className="ui-menu-item">
            <Icon name="chart" /> Статистика
          </Link>
          {signedIn ? (
            <button
              role="menuitem"
              type="button"
              className="ui-menu-item"
              onClick={() => {
                setOpen(false)
                void signOut()
              }}
            >
              <Icon name="logOut" /> Вийти
            </button>
          ) : (
            configured && (
              <Link role="menuitem" to={routes.login()} className="ui-menu-item">
                <Icon name="logIn" /> Увійти
              </Link>
            )
          )}
        </div>
      )}
    </div>
  )
}
