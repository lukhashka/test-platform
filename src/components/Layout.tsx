import { NavLink, Outlet } from 'react-router-dom'

// STUB — the shell agent replaces this with the real layout (header, nav, mobile tab bar).
export function Layout() {
  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: 16 }}>
      <nav className="row" style={{ marginBottom: 16 }}>
        <NavLink to="/">Головна</NavLink>
        <NavLink to="/library">Тести</NavLink>
        <NavLink to="/review">Повторення</NavLink>
        <NavLink to="/stats">Статистика</NavLink>
        <NavLink to="/settings">Профіль</NavLink>
      </nav>
      <Outlet />
    </div>
  )
}
