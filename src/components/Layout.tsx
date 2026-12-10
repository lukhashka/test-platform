import { Suspense, useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { routes } from '../lib/routes'
import { useApplyTheme } from '../lib/theme'
import '../styles/app.css'
import { Breadcrumbs, useDocumentTitle, useRouteCrumbs } from './Breadcrumbs'
import { useDueCount } from './hooks'
import { Icon, type IconName } from './Icon'
import { Logo } from './Logo'
import { PageSkeleton } from './PageSkeleton'
import { ProfileMenu } from './ProfileMenu'
import { SyncIndicator } from './SyncIndicator'
import { ToastHost, toast } from './Toast'

interface NavItem {
  to: string
  label: string
  icon: IconName
  badge?: boolean
  /** Also highlighted on every subject page (/<subject>/…). */
  subjects?: boolean
}

const NAV: NavItem[] = [
  { to: routes.home(), label: 'Головна', icon: 'home' },
  { to: routes.library(), label: 'Предмети', icon: 'book', subjects: true },
  { to: routes.review(), label: 'Повторення', icon: 'repeat', badge: true },
  { to: routes.stats(), label: 'Статистика', icon: 'chart' },
  { to: routes.settings(), label: 'Профіль', icon: 'user' },
]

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
  const crumbs = useRouteCrumbs()
  useDocumentTitle(crumbs)
  // Pages below a subject (set, practice, flashcards…) start their trail with "Предмети".
  const inSubjects = crumbs[0]?.to === routes.library() && crumbs.length > 1
  const navClass = (item: NavItem, base?: string) => ({ isActive }: { isActive: boolean }) =>
    [base, isActive || (item.subjects && inSubjects) ? 'active' : ''].filter(Boolean).join(' ') || undefined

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
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navClass(item)}>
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
        <Breadcrumbs crumbs={crumbs} />
        <div key={pathname} className="ui-route">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      <nav className="ui-tabbar" aria-label="Навігація">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navClass(item, 'ui-tab')}>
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
