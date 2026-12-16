import { describe, expect, it } from 'vitest'
import { content } from '../content'
import { routes } from '../lib/routes'
import { listPages } from '../../scripts/lib/pages.mjs'
import { crumbsFor, documentTitle } from './routeMeta'

const labels = (path: string, ctx = {}) => crumbsFor(path, ctx).map((c) => c.label)

describe('breadcrumbs', () => {
  it('trace a practice page back to the subject', () => {
    expect(labels(routes.practice('hp-level-2'))).toEqual(['Предмети', 'Господарське право', 'Тести · ІІ рівень', 'Тренування'])
    expect(documentTitle(crumbsFor(routes.practice('hp-level-2')))).toBe(
      'Тренування · Тести ІІ рівень · Господарське право — Тренажер',
    )
  })

  it('link every crumb but the current page', () => {
    const crumbs = crumbsFor(routes.flashcards('hp-terms'))
    expect(crumbs.slice(0, -1).map((c) => c.to)).toEqual([routes.library(), routes.subject('hospodarske-pravo'), routes.glossary('hp-terms')])
  })

  it('handle top-level, unknown and dynamic pages', () => {
    expect(labels('/')).toEqual([])
    expect(documentTitle(crumbsFor('/'))).toBe('Тренажер тестів')
    expect(labels('/statystyka')).toEqual(['Статистика'])
    expect(labels('/no-such-subject')).toEqual(['Предмети', 'Не знайдено'])
    expect(labels('/hospodarske-pravo/no-such-set')).toEqual(['Предмети', 'Господарське право', 'Не знайдено'])
    expect(labels('/hospodarske-pravo/testy-2-riven/nope')).toEqual(['Сторінку не знайдено'])
    expect(labels('/rezultat/x')).toEqual(['Статистика', 'Результат'])
    expect(labels('/rezultat/x', { attemptSetId: () => 'hp-level-3' })).toEqual([
      'Предмети',
      'Господарське право',
      'Тести · ІІІ рівень',
      'Результат',
    ])
  })
})

describe('prerendered pages (scripts/lib/pages.mjs)', () => {
  const pages = listPages(content)

  it('have the same titles the app sets at runtime', () => {
    for (const p of pages) expect(documentTitle(crumbsFor(p.path)), p.path).toBe(p.title)
  })

  it('cover every page a builder can produce for the content', () => {
    const paths = new Set(pages.map((p) => p.path))
    const built = [routes.home(), routes.library(), routes.review(), routes.stats(), routes.settings(), routes.login(), routes.customTest()]
    for (const s of content.subjects) built.push(routes.subject(s.id))
    for (const s of content.sets) built.push(routes.set(s.id), routes.practice(s.id), routes.exam(s.id), routes.review(s.id))
    for (const g of content.glossaries)
      built.push(routes.glossary(g.id), routes.flashcards(g.id), routes.termsQuiz(g.id), routes.review(g.id))
    for (const g of content.guides) built.push(routes.guide(g.id))
    for (const b of built) expect(paths, b).toContain(b)
    expect(paths.size).toBe(pages.length)
  })

  it('never resolve to "not found"', () => {
    for (const p of pages) expect(labels(p.path).join(' ')).not.toMatch(/знайдено/)
  })
})
