import { Link } from 'react-router-dom'
import { routes } from '../lib/routes'
import type { Subject } from '../types'

/**
 * "⚖️ Господарське право" above a set / glossary title, so it is always clear
 * which subject a test belongs to. `link={false}` inside cards that are links themselves.
 */
export function SubjectChip({ subject, link = true }: { subject: Subject; link?: boolean }) {
  const body = (
    <>
      <span aria-hidden="true">{subject.emoji}</span>
      {subject.title}
    </>
  )
  return link ? (
    <Link to={routes.subject(subject.id)} className="ui-subject-chip">
      {body}
    </Link>
  ) : (
    <span className="ui-subject-chip">{body}</span>
  )
}
