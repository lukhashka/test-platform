import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'

/** Friendly "not found" card, also used for unknown set / glossary ids. */
export function MissingContent({ title, text }: { title: string; text: string }) {
  return (
    <div className="pg-notfound">
      <EmptyState
        emoji="🧭"
        title={title}
        action={
          <>
            <Link to="/library" className="btn btn-primary">
              До тестів
            </Link>
            <Link to="/" className="btn btn-ghost">
              На головну
            </Link>
          </>
        }
      >
        {text}
      </EmptyState>
    </div>
  )
}

export function NotFoundPage() {
  return <MissingContent title="Сторінку не знайдено" text="Здається, ми трохи заблукали. Повернімося до навчання?" />
}
