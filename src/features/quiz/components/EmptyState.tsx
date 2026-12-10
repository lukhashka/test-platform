import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import '../quiz.css'
import { routes } from '../../../lib/routes'

interface Props {
  emoji: string
  title: string
  children?: ReactNode
  actions?: ReactNode
}

export function EmptyState({ emoji, title, children, actions }: Props) {
  return (
    <section className="card qz-empty">
      <div className="qz-empty-emoji" aria-hidden="true">
        {emoji}
      </div>
      <h2>{title}</h2>
      {children && <div className="muted">{children}</div>}
      {actions && <div className="qz-empty-actions">{actions}</div>}
    </section>
  )
}

/** A set / glossary / attempt id that is not (or no longer) in the content. */
export function MissingContent({ title }: { title: string }) {
  return (
    <EmptyState
      emoji="🔍"
      title={title}
      actions={
        <Link className="btn btn-primary" to={routes.library()}>
          До бібліотеки
        </Link>
      }
    >
      Можливо, посилання застаріло після оновлення бази.
    </EmptyState>
  )
}
