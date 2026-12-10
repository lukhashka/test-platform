import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useProgress } from '../lib/store'
import { Icon } from './Icon'
import { crumbsFor, documentTitle, type Crumb } from './routeMeta'

/** Breadcrumbs of the current route (from the route handles in routeMeta.ts). */
export function useRouteCrumbs(): Crumb[] {
  const { pathname } = useLocation()
  const { attempts } = useProgress()
  return useMemo(
    () => crumbsFor(pathname, { attemptSetId: (id) => attempts.find((a) => a.id === id)?.setId }),
    [pathname, attempts],
  )
}

/** Keeps document.title in step with the route. */
export function useDocumentTitle(crumbs: Crumb[]) {
  const title = documentTitle(crumbs)
  useEffect(() => {
    document.title = title
  }, [title])
}

/** "Предмети › Господарське право › Тести · ІІ рівень › Тренування". Hidden on top-level pages. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  const list = useRef<HTMLOListElement>(null)
  const key = crumbs.map((c) => c.label).join('|')
  // On narrow screens the trail scrolls sideways; keep the current page in view.
  useLayoutEffect(() => {
    const el = list.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [key])

  if (crumbs.length < 2) return null
  return (
    <nav className="ui-crumbs" aria-label="Де я">
      <ol ref={list}>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={`${i}-${c.label}`}>
              {i > 0 && <Icon name="chevronRight" size={14} />}
              {last || !c.to ? (
                <span aria-current={last ? 'page' : undefined}>{c.label}</span>
              ) : (
                <Link to={c.to}>{c.label}</Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
