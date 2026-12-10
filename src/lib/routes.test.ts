import { describe, expect, it } from 'vitest'
import { content } from '../content'
import { RESERVED_SUBJECT_SLUGS } from '../../scripts/lib/manifest.mjs'
import { SEG, legacyHashToPath, readPracticeQuery, readSectionQuery, routes, sectionQuery } from './routes'

const qs = (path: string) => new URLSearchParams(path.split('?')[1] ?? '')

describe('route builders', () => {
  it('build subject-scoped slug paths from ids', () => {
    expect(routes.home()).toBe('/')
    expect(routes.library()).toBe('/predmety')
    expect(routes.subject('hospodarske-pravo')).toBe('/hospodarske-pravo')
    expect(routes.set('hp-level-2')).toBe('/hospodarske-pravo/testy-2-riven')
    expect(routes.practice('hp-level-2')).toBe('/hospodarske-pravo/testy-2-riven/trenuvannia')
    expect(routes.exam('hp-level-3')).toBe('/hospodarske-pravo/testy-3-riven/ispyt')
    expect(routes.review('hp-level-2')).toBe('/hospodarske-pravo/testy-2-riven/povtorennia')
    expect(routes.review()).toBe('/povtorennia')
    expect(routes.glossary('hp-terms')).toBe('/hospodarske-pravo/terminy')
    expect(routes.flashcards('hp-terms')).toBe('/hospodarske-pravo/terminy/kartky')
    expect(routes.termsQuiz('hp-terms')).toBe('/hospodarske-pravo/terminy/test')
    expect(routes.review('hp-terms')).toBe('/hospodarske-pravo/terminy/povtorennia')
    expect(routes.attempt('a-1')).toBe('/rezultat/a-1')
    expect(routes.customTest()).toBe('/svii-test')
    expect(routes.stats()).toBe('/statystyka')
    expect(routes.login()).toBe('/vkhid')
    expect(routes.settings()).toBe('/profil')
    expect(routes.settings({ recovery: true })).toBe('/profil?vidnovlennia=1')
  })

  it('keep query strings readable and round-trip them', () => {
    const p = routes.practice('hp-level-2', { only: 'wrong', ids: ['q_a', 'q_b'] })
    expect(p).toBe('/hospodarske-pravo/testy-2-riven/trenuvannia?tilky=pomylky&pytannia=q_a,q_b')
    expect(readPracticeQuery(qs(p))).toEqual({ only: 'wrong', ids: ['q_a', 'q_b'] })
    expect(readPracticeQuery(qs(routes.practice('hp-level-2', { only: 'new' })))).toEqual({ only: 'new', ids: undefined })
    expect(readPracticeQuery(qs(routes.practice('hp-level-2', { only: 'starred' })))).toEqual({ only: 'starred', ids: undefined })
    const f = routes.flashcards('hp-terms', 'Акції та голосування')
    expect(readSectionQuery(qs(f))).toBe('Акції та голосування')
    expect(readSectionQuery(new URLSearchParams(sectionQuery('Розділ & ще')))).toBe('Розділ & ще')
    expect(sectionQuery(null)).toEqual({})
  })

  it('ignore unknown filter values', () => {
    expect(readPracticeQuery(new URLSearchParams('tilky=constructor'))).toEqual({ only: undefined, ids: undefined })
  })

  it('send unknown ids to the library instead of a broken URL', () => {
    expect(routes.set('gone')).toBe('/predmety')
    expect(routes.practice('gone', { only: 'wrong' })).toBe('/predmety')
    expect(routes.review('gone')).toBe('/povtorennia')
  })

  it('never let a subject slug shadow a page of the site', () => {
    const topLevel = [SEG.library, SEG.review, SEG.stats, SEG.settings, SEG.login, SEG.attempt, SEG.customTest]
    for (const seg of topLevel) expect(RESERVED_SUBJECT_SLUGS).toContain(seg)
    for (const s of content.subjects) expect(RESERVED_SUBJECT_SLUGS).not.toContain(s.slug ?? s.id)
  })
})

describe('legacy #/ links', () => {
  it.each([
    ['#/', '/'],
    ['#/library', '/predmety'],
    ['#/set/hp-level-2', '/hospodarske-pravo/testy-2-riven'],
    ['#/glossary/hp-terms', '/hospodarske-pravo/terminy'],
    ['#/practice/hp-level-2', '/hospodarske-pravo/testy-2-riven/trenuvannia'],
    ['#/practice/hp-level-2?only=wrong', '/hospodarske-pravo/testy-2-riven/trenuvannia?tilky=pomylky'],
    ['#/practice/hp-level-2?ids=q_1,q_2', '/hospodarske-pravo/testy-2-riven/trenuvannia?pytannia=q_1,q_2'],
    ['#/exam/hp-level-3', '/hospodarske-pravo/testy-3-riven/ispyt'],
    ['#/review', '/povtorennia'],
    ['#/review?set=hp-terms', '/hospodarske-pravo/terminy/povtorennia'],
    ['#/flashcards/hp-terms?section=%D0%90%D0%BA%D1%86%D1%96%D1%97', '/hospodarske-pravo/terminy/kartky?rozdil=%D0%90%D0%BA%D1%86%D1%96%D1%97'],
    ['#/terms-quiz/hp-terms', '/hospodarske-pravo/terminy/test'],
    ['#/attempt/abc-123', '/rezultat/abc-123'],
    ['#/custom', '/svii-test'],
    ['#/stats', '/statystyka'],
    ['#/login', '/vkhid'],
    ['#/settings', '/profil'],
    ['#/settings?recovery=1', '/profil?vidnovlennia=1'],
    ['#/set/deleted-set', '/predmety'],
    ['#/whatever/else', '/whatever/else'],
  ])('%s → %s', (hash, path) => {
    expect(legacyHashToPath(hash)).toBe(path)
  })

  it('leaves auth hashes and plain anchors alone', () => {
    expect(legacyHashToPath('')).toBeNull()
    expect(legacyHashToPath('#main')).toBeNull()
    expect(legacyHashToPath('#access_token=abc&type=recovery')).toBeNull()
    expect(legacyHashToPath('#error=access_denied&error_code=otp_expired')).toBeNull()
    expect(legacyHashToPath('#/settings#access_token=abc&refresh_token=x&type=recovery')).toBeNull()
    expect(legacyHashToPath('#/#error=x')).toBeNull()
  })
})
