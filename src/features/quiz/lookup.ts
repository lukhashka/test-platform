import type { Glossary, Question, Term, TestSet } from '../../types'
import { prepareQuestion, prepareTerm, type SessionItem } from './engine'
import { getGlossary, getSet, itemIndex } from '../../content'
import { routes } from '../../lib/routes'

export type FoundItem =
  | { kind: 'question'; set: TestSet; question: Question }
  | { kind: 'term'; glossary: Glossary; term: Term }

/** Resolve an item id from progress data; undefined if it left the content. */
export function findItem(itemId: string): FoundItem | undefined {
  const ref = itemIndex.get(itemId)
  if (!ref) return undefined
  if (ref.kind === 'question') {
    const set = getSet(ref.setId)
    const question = set?.questions.find((q) => q.id === itemId)
    return set && question ? { kind: 'question', set, question } : undefined
  }
  const glossary = getGlossary(ref.setId)
  const term = glossary?.terms.find((t) => t.id === itemId)
  return glossary && term ? { kind: 'term', glossary, term } : undefined
}

/** Terms of a glossary, optionally one section (unknown section = all). */
export function termsOf(glossary: Glossary, section: string | null): Term[] {
  if (!section || !glossary.sections.includes(section)) return glossary.terms
  return glossary.terms.filter((t) => t.section === section)
}

/**
 * RFC 4122 v4 UUID (the server column is `uuid`). randomUUID() exists only
 * in secure contexts, so e.g. a phone opening the dev server over LAN uses
 * the getRandomValues fallback.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Build a review/practice item for any stored item id (terms ask definition → term). */
export function sessionItemFor(itemId: string, shuffleChoices: boolean): SessionItem | undefined {
  const found = findItem(itemId)
  if (!found) return undefined
  if (found.kind === 'question') return prepareQuestion(found.question, found.set.id, { shuffleChoices })
  return prepareTerm(found.term, found.glossary.id, found.glossary.terms, 'def-to-term')
}

/** Where "back" goes for a set or glossary id (null = mixed review). */
export function homeOf(setId: string | null): { to: string; label: string; title: string } {
  const set = setId ? getSet(setId) : undefined
  if (set) return { to: routes.set(set.id), label: 'До тесту', title: set.title }
  const glossary = setId ? getGlossary(setId) : undefined
  if (glossary) return { to: routes.glossary(glossary.id), label: 'До термінів', title: glossary.title }
  return { to: routes.home(), label: 'На головну', title: 'Повторення' }
}
