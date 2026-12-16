// ─────────────────────────────────────────────────────────────
// Route tree without elements: paths + handles (breadcrumbs, page title).
// App.tsx attaches the page components by route id; Layout turns the
// handles of the matched routes into the breadcrumb bar and document.title.
// scripts/lib/pages.mjs builds the same titles for the prerendered HTML
// (src/components/routeMeta.test.ts keeps the two in agreement).
// ─────────────────────────────────────────────────────────────

import { matchRoutes, type Params, type RouteObject } from 'react-router-dom'
import { getGlossary, getSet, getSubject, getSubjectBySlug } from '../content'
import { PARAM, SEG, resolveItem, routes } from '../lib/routes'

export interface Crumb {
  label: string
  /** Link target; the last crumb (current page) is never a link. */
  to?: string
  /** Left out of document.title (e.g. "Предмети" in front of a subject). */
  notInTitle?: boolean
}

export interface CrumbContext {
  /** Set / glossary id an attempt belongs to (for /rezultat/:id). */
  attemptSetId?: (attemptId: string) => string | null | undefined
}

export interface RouteHandle {
  crumbs: (params: Params, ctx: CrumbContext) => Crumb[]
}

export type RouteId =
  | 'home'
  | 'library'
  | 'review'
  | 'stats'
  | 'settings'
  | 'login'
  | 'customTest'
  | 'attempt'
  | 'subject'
  | 'subjectPage'
  | 'item'
  | 'itemPage'
  | 'practice'
  | 'exam'
  | 'itemReview'
  | 'flashcards'
  | 'termsQuiz'
  | 'notFound'

export interface MetaRoute {
  id: RouteId
  path?: string
  index?: true
  handle?: RouteHandle
  children?: MetaRoute[]
}

export const SITE_NAME = 'Тренажер'
export const HOME_TITLE = 'Тренажер тестів'

const NOT_FOUND = 'Не знайдено'
const page = (label: string): RouteHandle => ({ crumbs: () => [{ label }] })
const libraryCrumb = (notInTitle: boolean): Crumb => ({ label: 'Предмети', to: routes.library(), notInTitle })

/** Crumbs from "Предмети" down to a set / glossary, by id. */
function itemTrail(setOrGlossaryId: string): Crumb[] | null {
  const item = getSet(setOrGlossaryId) ?? getGlossary(setOrGlossaryId)
  const subject = item && getSubject(item.subjectId)
  if (!item || !subject) return null
  return [
    libraryCrumb(true),
    { label: subject.title, to: routes.subject(subject.id) },
    { label: item.title, to: itemTo(item.id) },
  ]
}
const itemTo = (id: string) => (getSet(id) ? routes.set(id) : routes.glossary(id))

const subjectHandle: RouteHandle = {
  crumbs: (params) => {
    const subject = getSubjectBySlug(params[PARAM.subject] ?? '')
    return [libraryCrumb(true), subject ? { label: subject.title, to: routes.subject(subject.id) } : { label: NOT_FOUND }]
  },
}

const itemHandle: RouteHandle = {
  crumbs: (params) => {
    if (!getSubjectBySlug(params[PARAM.subject] ?? '')) return [] // the subject crumb already says "not found"
    const item = resolveItem(params[PARAM.subject], params[PARAM.item])
    if (!item) return [{ label: NOT_FOUND }]
    switch (item.kind) {
      case 'set':
        return [{ label: item.set.title, to: routes.set(item.set.id) }]
      case 'glossary':
        return [{ label: item.glossary.title, to: routes.glossary(item.glossary.id) }]
      case 'guide':
        return [{ label: item.guide.title, to: routes.guide(item.guide.id) }]
    }
  },
}

const attemptHandle: RouteHandle = {
  crumbs: (params, ctx) => {
    const setId = ctx.attemptSetId?.(params[PARAM.attempt] ?? '')
    const trail = setId ? itemTrail(setId) : null
    return [...(trail ?? [{ label: 'Статистика', to: routes.stats() }]), { label: 'Результат' }]
  },
}

export const routeTree: MetaRoute[] = [
  { id: 'home', index: true },
  { id: 'library', path: SEG.library, handle: page('Предмети') },
  { id: 'review', path: SEG.review, handle: page('Повторення') },
  { id: 'stats', path: SEG.stats, handle: page('Статистика') },
  { id: 'settings', path: SEG.settings, handle: page('Профіль') },
  { id: 'login', path: SEG.login, handle: page('Вхід') },
  { id: 'customTest', path: SEG.customTest, handle: page('Свій тест') },
  { id: 'attempt', path: `${SEG.attempt}/:${PARAM.attempt}`, handle: attemptHandle },
  {
    id: 'subject',
    path: `:${PARAM.subject}`,
    handle: subjectHandle,
    children: [
      { id: 'subjectPage', index: true },
      {
        id: 'item',
        path: `:${PARAM.item}`,
        handle: itemHandle,
        children: [
          { id: 'itemPage', index: true },
          { id: 'practice', path: SEG.practice, handle: page('Тренування') },
          { id: 'exam', path: SEG.exam, handle: page('Іспит') },
          { id: 'itemReview', path: SEG.review, handle: page('Повторення') },
          { id: 'flashcards', path: SEG.flashcards, handle: page('Картки') },
          { id: 'termsQuiz', path: SEG.termsQuiz, handle: page('Тест') },
        ],
      },
    ],
  },
  { id: 'notFound', path: '*', handle: page('Сторінку не знайдено') },
]

/** Breadcrumbs for a router pathname (without the base). */
export function crumbsFor(pathname: string, ctx: CrumbContext = {}): Crumb[] {
  const matches = matchRoutes(routeTree as RouteObject[], pathname) ?? []
  return matches.flatMap((m) => (m.route.handle as RouteHandle | undefined)?.crumbs(m.params, ctx) ?? [])
}

/** "Тренування · Тести ІІ рівень · Господарське право — Тренажер"; the home page keeps the site title. */
export function documentTitle(crumbs: Crumb[]): string {
  const parts = crumbs
    .filter((c) => !c.notInTitle)
    .reverse()
    .map((c) => c.label.replace(/\s+·\s+/g, ' '))
  return parts.length ? `${parts.join(' · ')} — ${SITE_NAME}` : HOME_TITLE
}
