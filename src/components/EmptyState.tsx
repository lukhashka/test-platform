import type { ReactNode } from 'react'

interface EmptyStateProps {
  emoji?: string
  title: string
  children?: ReactNode
  /** Buttons / links shown under the text. */
  action?: ReactNode
  compact?: boolean
}

export function EmptyState({ emoji = '🌸', title, children, action, compact }: EmptyStateProps) {
  return (
    <div className={compact ? 'ui-empty ui-empty-compact' : 'ui-empty'}>
      <div className="ui-empty-emoji" aria-hidden="true">
        {emoji}
      </div>
      <p className="ui-empty-title">{title}</p>
      {children && <div className="ui-empty-text">{children}</div>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  )
}
