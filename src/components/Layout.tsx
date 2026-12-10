import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useSettings } from '../lib/store'
import '../styles/app.css'
import { useDueCount } from './hooks'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'
import { ProfileMenu } from './ProfileMenu'
import { SyncIndicator } from './SyncIndicator'
import { ToastHost, toast } from './Toast'

interface NavItem {
  to: string
  label: string
  icon: IconName
  badge?: boolean
}

const NAV: NavItem[] = [
  { to: '/', label: 'Головна', icon: 'home' },
  { to: '/library', label: 'Тести', icon: 'book' },
  { to: '/review', label: 'Повторення', icon: 'repeat', badge: true },
  { to: '/stats', label: 'Статистика', icon: 'chart' },
  { to: '/settings', label: 'Профіль', icon: 'user' },
]

function useApplyTheme() {
  const { theme } = useSettings()
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
  }, [theme])
}

function useScrollToTopOnNavigate() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
}

/** One-off messages from e-mail links ("Пошту підтверджено") become a toast. */
function useAuthNoticeToast() {
  const { notice, clearNotice } = useAuth()
  const shown = useRef<string | null>(null) // StrictMode runs effects twice
  useEffect(() => {
    if (!notice) {
      shown.current = null
      return
    }
    if (shown.current === notice) return
    shown.current = notice
    toast(notice, 'info', 5000)
    clearNotice()
  }, [notice, clearNotice])
}

function Badge({ n }: { n: number }) {
  if (n <= 0) return null
  return (
    <span className="ui-badge" aria-label={`${n} до повторення`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

export function Layout() {
  useApplyTheme()
  useScrollToTopOnNavigate()
  useAuthNoticeToast()
  const { pathname } = useLocation()
  const due = useDueCount()

  return (
    <div className="ui-shell">
      <a className="ui-skip" href="#main">
        До змісту
      </a>
      <header className="ui-header">
        <div className="ui-header-inner">
          <Logo />
          <nav className="ui-topnav" aria-label="Основна навігація">
            {NAV.slice(0, 4).map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'}>
                {item.label}
                {item.badge && <Badge n={due} />}
              </NavLink>
            ))}
          </nav>
          <div className="ui-header-end">
            <SyncIndicator />
            <ProfileMenu />
          </div>
        </div>
      </header>

      <main id="main" className="ui-main">
        <div key={pathname} className="ui-route">
          <Outlet />
        </div>
      </main>

      <nav className="ui-tabbar" aria-label="Навігація">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className="ui-tab">
            <span className="ui-tab-pill">
              <Icon name={item.icon} size={22} />
              {item.badge && <Badge n={due} />}
            </span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <ToastHost />
    </div>
  )
}
