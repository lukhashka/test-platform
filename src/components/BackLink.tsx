import { Link } from 'react-router-dom'
import { Icon } from './Icon'

export function BackLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="pg-back">
      <Icon name="chevronLeft" size={18} />
      {children}
    </Link>
  )
}
