import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export type Tone = 'accent' | 'pink' | 'peach' | 'mint'

interface StatTileProps {
  label: string
  value: ReactNode
  icon?: IconName
  hint?: ReactNode
  tone?: Tone
}

export function StatTile({ label, value, icon, hint, tone = 'accent' }: StatTileProps) {
  return (
    <div className={`ui-stat ui-tone-${tone}`}>
      {icon && (
        <span className="ui-stat-icon">
          <Icon name={icon} size={18} />
        </span>
      )}
      <span className="ui-stat-value">{value}</span>
      <span className="ui-stat-label">{label}</span>
      {hint && <span className="ui-stat-hint">{hint}</span>}
    </div>
  )
}
