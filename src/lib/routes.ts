// ─────────────────────────────────────────────────────────────
// The ONLY place that knows what URLs look like. Every Link / navigate()
// in the app must build its path here, so the URL scheme can change
// without touching pages. Builders take ids; URLs carry slugs (from
// sources/manifest.json via the importer), looked up from content here.
//
// URL scheme (BrowserRouter under import.meta.env.BASE_URL = /test-platform/),
// Ukrainian words transliterated by the official KMU-2010 table:
//
//   /                                      Головна
//   /predmety                              Предмети (library)
//   /<subject>                             subject page          /hospodarske-pravo
//   /<subject>/<set>                       set page              /hospodarske-pravo/testy-2-riven
//   /<subject>/<set>/trenuvannia           practice              ?tilky=pomylky|novi|poznacheni  ?pytannia=q_a,q_b
//   /<subject>/<set>/ispyt                 exam
//   /<subject>/<set>/povtorennia           review of one set
//   /<subject>/<glossary>                  glossary              /hospodarske-pravo/terminy
//   /<subject>/<glossary>/kartky           flashcards            ?rozdil=<section name>
//   /<subject>/<glossary>/test             "guess the term" quiz ?rozdil=<section name>
//   /<subject>/<glossary>/povtorennia      review of one glossary
//   /<subject>/<guide>                     instruction page      /tsyfrovizatsiia/instruktsiia-blokchein
//   /povtorennia                           review of everything
//   /rezultat/<attemptId>                  one finished attempt
//   /svii-test                             "Свій тест" builder
//   /statystyka   /profil (?vidnovlennia=1)   /vkhid
//
// Old HashRouter links (#/practice/hp-level-2?ids=…) are rewritten to these
// paths before the router starts: see legacyHashToPath() / redirectLegacyHash().
// scripts/prerender.mjs writes an index.html for every static path above.
// ─────────────────────────────────────────────────────────────

import { useParams } from 'react-router-dom'
import {
  findSubjectItem,
  getGlossary,
  getGuide,
  getSet,
  getSubject,
  getSubjectBySlug,
  slugOf,
  type SubjectItem,
} from '../content'
import type { Glossary, Subject, TestSet } from '../types'

/** Path segments. The top-level ones are reserved in scripts/lib/manifest.mjs (RESERVED_SUBJECT_SLUGS). */
export const SEG = {
  library: 'predmety',
  review: 'povtorennia',
  stats: 'statystyka',
  settings: 'profil',
  login: 'vkhid',
  attempt: 'rezultat',
  customTest: 'svii-test',
  // below /<subject>/<set>
  practice: 'trenuvannia',
  exam: 'ispyt',
  // below /<subject>/<glossary>
  flashcards: 'kartky',
  termsQuiz: 'test',
} as const

/** Route param names (App.tsx route table). */
export const PARAM = { subject: 'subjectSlug', item: 'itemSlug', attempt: 'attemptId' } as const

/** Router basename: the Vite base without its trailing slash ("/test-platform"), "" at the site root. */
export const BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, '')

/** Query parameter names and values. Pages read them only through the read* helpers below. */
const Q = { only: 'tilky', ids: 'pytannia', section: 'rozdil', recovery: 'vidnovlennia' } as const
const ONLY_TO_URL = { wrong: 'pomylky', new: 'novi', starred: 'poznacheni' } as const
const ONLY_FROM_URL: Record<string, PracticeOnly> = { pomylky: 'wrong', novi: 'new', poznacheni: 'starred', wrong: 'wrong', new: 'new', starred: 'starred' }

/** Query string that stays readable: commas unescaped, spaces as "+". */
function withQuery(path: string, query: Record<string, string | undefined>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(query))
    if (v) parts.push(`${k}=${encodeURIComponent(v).replace(/%2C/gi, ',').replace(/%20/g, '+')}`)
  return parts.length ? `${path}?${parts.join('&')}` : path
}

const subjectPath = (s: Subject) => `/${slugOf(s)}`

/** "/<subject>/<item>" for a set, glossary or guide id, or null if it no longer exists. */
function itemPath(itemId: string): string | null {
  const item = getSet(itemId) ?? getGlossary(itemId) ?? getGuide(itemId)
  const subject = item && getSubject(item.subjectId)
  return item && subject ? `${subjectPath(subject)}/${slugOf(item)}` : null
}

const LIBRARY = `/${SEG.library}`

/** Practice filter: only wrong, new, or starred questions. */
export type PracticeOnly = 'wrong' | 'new' | 'starred'

export interface PracticeQuery {
  only?: PracticeOnly
  ids?: string[]
}

/** Path builders (without the base; Link / navigate add it). Unknown ids lead to the library. */
export const routes = {
  home: () => '/',
  library: () => LIBRARY,
  subject: (subjectId: string) => {
    const s = getSubject(subjectId)
    return s ? subjectPath(s) : LIBRARY
  },
  set: (setId: string) => itemPath(setId) ?? LIBRARY,
  glossary: (glossaryId: string) => itemPath(glossaryId) ?? LIBRARY,
  /** Instruction page (Markdown guide). */
  guide: (guideId: string) => itemPath(guideId) ?? LIBRARY,
  practice: (setId: string, q: PracticeQuery = {}) => {
    const base = itemPath(setId)
    if (!base) return LIBRARY
    return withQuery(`${base}/${SEG.practice}`, {
      [Q.only]: q.only && ONLY_TO_URL[q.only],
      [Q.ids]: q.ids?.length ? q.ids.join(',') : undefined,
    })
  },
  exam: (setId: string) => {
    const base = itemPath(setId)
    return base ? `${base}/${SEG.exam}` : LIBRARY
  },
  /** Review of one set / glossary (nested under it), or of everything when no id is given. */
  review: (setOrGlossaryId?: string) => {
    const base = setOrGlossaryId ? itemPath(setOrGlossaryId) : null
    return base ? `${base}/${SEG.review}` : `/${SEG.review}`
  },
  flashcards: (glossaryId: string, section?: string) => {
    const base = itemPath(glossaryId)
    return base ? withQuery(`${base}/${SEG.flashcards}`, { [Q.section]: section }) : LIBRARY
  },
  termsQuiz: (glossaryId: string, section?: string) => {
    const base = itemPath(glossaryId)
    return base ? withQuery(`${base}/${SEG.termsQuiz}`, { [Q.section]: section }) : LIBRARY
  },
  attempt: (attemptId: string) => `/${SEG.attempt}/${encodeURIComponent(attemptId)}`,
  customTest: () => `/${SEG.customTest}`,
  stats: () => `/${SEG.stats}`,
  login: () => `/${SEG.login}`,
  settings: (q: { recovery?: boolean } = {}) =>
    withQuery(`/${SEG.settings}`, { [Q.recovery]: q.recovery ? '1' : undefined }),
  /**
   * Browser path including the site base, for code outside the router
   * (history.replaceState, share links): routes.href(routes.home()) → "/test-platform/".
   */
  href: (path: string) => `${BASENAME}${path}`,
}

// ───────────────────────── reading the URL ─────────────────────────

/** Practice filter from the query (the old ?only=wrong|new&ids= names are accepted too). */
export function readPracticeQuery(params: URLSearchParams): PracticeQuery {
  const rawOnly = params.get(Q.only) ?? params.get('only')
  const only = rawOnly && Object.hasOwn(ONLY_FROM_URL, rawOnly) ? ONLY_FROM_URL[rawOnly] : undefined
  const ids = (params.get(Q.ids) ?? params.get('ids'))?.split(',').filter(Boolean)
  return { only, ids: ids?.length ? ids : undefined }
}

/** Glossary section from the query (flashcards / terms quiz), or null = all sections. */
export function readSectionQuery(params: URLSearchParams): string | null {
  return params.get(Q.section) ?? params.get('section') ?? null
}

/** For setSearchParams(): sectionQuery('Розділ') → { rozdil: 'Розділ' }; null → {} (all sections). */
export function sectionQuery(section: string | null | undefined): Record<string, string> {
  return section ? { [Q.section]: section } : {}
}

export function resolveItem(subjectSlug: string | undefined, itemSlug: string | undefined): SubjectItem | undefined {
  const subject = subjectSlug ? getSubjectBySlug(subjectSlug) : undefined
  return subject && itemSlug ? findSubjectItem(subject, itemSlug) : undefined
}

/** Subject of the current /<subject>/… route. */
export function useRouteSubject(): Subject | undefined {
  const slug = useParams()[PARAM.subject]
  return slug ? getSubjectBySlug(slug) : undefined
}

/** Set, glossary or guide of the current /<subject>/<item>/… route. */
export function useRouteItem(): SubjectItem | undefined {
  const params = useParams()
  return resolveItem(params[PARAM.subject], params[PARAM.item])
}

/** Test set of the current /<subject>/<set>/… route (undefined if unknown or a glossary). */
export function useRouteSet(): TestSet | undefined {
  const item = useRouteItem()
  return item?.kind === 'set' ? item.set : undefined
}

/** Glossary of the current /<subject>/<glossary>/… route (undefined if unknown or a set). */
export function useRouteGlossary(): Glossary | undefined {
  const item = useRouteItem()
  return item?.kind === 'glossary' ? item.glossary : undefined
}

/** Review scope: the set / glossary id on /<subject>/<item>/povtorennia, null on /povtorennia. */
export function useReviewScope(): string | null {
  const item = useRouteItem()
  if (!item) return null
  return item.kind === 'set' ? item.set.id : item.kind === 'glossary' ? item.glossary.id : null
}

// ───────────────────────── old #/ links ─────────────────────────

/**
 * Clean path for an old HashRouter hash ("#/practice/hp-level-2?ids=q_1"), or
 * null when the hash is not an old route: empty, an in-page anchor, or a
 * Supabase auth hash (#access_token=…, #error=…, type=recovery), which
 * src/lib/supabase.ts handles.
 */
export function legacyHashToPath(hash: string): string | null {
  if (!hash.startsWith('#/')) return null
  if (/(?:access_token|refresh_token|error|error_code)=|type=recovery/.test(hash)) return null
  const raw = hash.slice(1)
  const qi = raw.indexOf('?')
  const q = new URLSearchParams(qi < 0 ? '' : raw.slice(qi + 1))
  let parts: string[]
  try {
    parts = (qi < 0 ? raw : raw.slice(0, qi)).split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return routes.home()
  }
  const [head, id = ''] = parts
  const opt = (k: string) => q.get(k) ?? undefined
  switch (head) {
    case undefined:
      return routes.home()
    case 'library':
      return routes.library()
    case 'set':
      return routes.set(id)
    case 'glossary':
      return routes.glossary(id)
    case 'practice':
      return routes.practice(id, readPracticeQuery(q))
    case 'exam':
      return routes.exam(id)
    case 'review':
      return routes.review(opt('set'))
    case 'flashcards':
      return routes.flashcards(id, opt('section'))
    case 'terms-quiz':
      return routes.termsQuiz(id, opt('section'))
    case 'attempt':
      return id ? routes.attempt(id) : routes.stats()
    case 'custom':
      return routes.customTest()
    case 'stats':
      return routes.stats()
    case 'login':
      return routes.login()
    case 'settings':
      return routes.settings({ recovery: q.get('recovery') === '1' })
    default:
      return '/' + parts.map(encodeURIComponent).join('/') // unknown → the "not found" page
  }
}

/** Call once before the router renders: turns an old #/… URL into its clean path (no reload, no extra history entry). */
export function redirectLegacyHash(): void {
  if (typeof window === 'undefined') return
  const path = legacyHashToPath(window.location.hash)
  if (path !== null) window.history.replaceState(window.history.state, '', routes.href(path))
}
