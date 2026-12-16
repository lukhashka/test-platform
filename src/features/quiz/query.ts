import { useParams, useSearchParams } from 'react-router-dom'
import type { Glossary, TestSet } from '../../types'
import { getGlossary, getSet } from '../../content'
import { PARAM, readPracticeQuery, readSectionQuery, sectionQuery, useRouteItem, type PracticeOnly } from '../../lib/routes'

// ─────────────────────────────────────────────────────────────
// The ONLY place quiz pages read the URL (path params and query).
// Names/encodings live in src/lib/routes.ts; this module adapts them,
// and still understands the old /practice/:setId-style params, so the
// pages work before and after the route table switches to slugs.
// ─────────────────────────────────────────────────────────────

export interface PracticeUrl {
  only?: PracticeOnly
  ids?: string[]
}

export const readPracticeUrl = (params: URLSearchParams): PracticeUrl => readPracticeQuery(params)

/** Glossary section (flashcards / terms quiz), null = all. */
export const readSection = (params: URLSearchParams): string | null => readSectionQuery(params)

/** For setSearchParams() when the section changes in place. */
export const sectionParams = (section: string | null): Record<string, string> => sectionQuery(section)

/** Test set of the current route: /<subject>/<set>/… or the old /practice/:setId, /exam/:setId. */
export function useQuizSet(): TestSet | undefined {
  const item = useRouteItem()
  const { setId } = useParams()
  if (item) return item.kind === 'set' ? item.set : undefined
  return setId ? getSet(setId) : undefined
}

/** Glossary of the current route: /<subject>/<glossary>/… or the old /flashcards/:glossaryId. */
export function useQuizGlossary(): Glossary | undefined {
  const item = useRouteItem()
  const { glossaryId } = useParams()
  if (item) return item.kind === 'glossary' ? item.glossary : undefined
  return glossaryId ? getGlossary(glossaryId) : undefined
}

/** Review scope: the set/glossary of /<subject>/<item>/povtorennia (or the old ?set=), null = everything. */
export function useReviewScopeId(): string | null {
  const item = useRouteItem()
  const [params] = useSearchParams()
  if (item) return item.kind === 'set' ? item.set.id : item.kind === 'glossary' ? item.glossary.id : null
  return params.get('set')
}

/** Attempt id of the result page route. */
export function useAttemptIdParam(): string {
  return useParams()[PARAM.attempt] ?? ''
}
