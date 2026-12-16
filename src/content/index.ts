import type { ContentIndex, Glossary, Guide, Subject, TestSet } from '../types'

// The importer (scripts/import-docx.mjs) writes:
//   generated/subjects.json        -> Subject[]
//   generated/set.<id>.json        -> TestSet
//   generated/glossary.<id>.json   -> Glossary
//   generated/guide.<id>.json      -> Guide (Markdown instruction page)
// Everything is bundled at build time, so the site works offline.
const files = import.meta.glob<{ default: unknown }>('./generated/*.json', { eager: true })

const sets: TestSet[] = []
const glossaries: Glossary[] = []
const guides: Guide[] = []
let subjects: Subject[] = []

for (const [path, mod] of Object.entries(files)) {
  const name = path.split('/').pop()!
  if (name === 'subjects.json') subjects = mod.default as Subject[]
  else if (name.startsWith('set.')) sets.push(mod.default as TestSet)
  else if (name.startsWith('glossary.')) glossaries.push(mod.default as Glossary)
  else if (name.startsWith('guide.')) guides.push(mod.default as Guide)
}

export const content: ContentIndex = { subjects, sets, glossaries, guides }

export const getSet = (id: string) => sets.find((s) => s.id === id)
export const getGlossary = (id: string) => glossaries.find((g) => g.id === id)
export const getGuide = (id: string) => guides.find((g) => g.id === id)
export const getSubject = (id: string) => subjects.find((s) => s.id === id)

/** Map itemId -> { setId, item } for every question and term. */
export const itemIndex = new Map<string, { setId: string; kind: 'question' | 'term' }>()
for (const s of sets) for (const q of s.questions) itemIndex.set(q.id, { setId: s.id, kind: 'question' })
for (const g of glossaries) for (const t of g.terms) itemIndex.set(t.id, { setId: g.id, kind: 'term' })

// ── URL slugs (see src/lib/routes.ts). Ids stay internal; URLs carry slugs. ──

/** URL segment of a subject, set or glossary (its `slug`, else its id). */
export const slugOf = (x: { id: string; slug?: string }) => x.slug ?? x.id

export const getSubjectBySlug = (slug: string) => subjects.find((s) => slugOf(s) === slug)

/** A set, glossary or guide of one subject, found by its URL slug. */
export type SubjectItem =
  | { kind: 'set'; set: TestSet }
  | { kind: 'glossary'; glossary: Glossary }
  | { kind: 'guide'; guide: Guide }

export function findSubjectItem(subject: Subject, slug: string): SubjectItem | undefined {
  const set = sets.find((s) => s.subjectId === subject.id && slugOf(s) === slug)
  if (set) return { kind: 'set', set }
  const glossary = glossaries.find((g) => g.subjectId === subject.id && slugOf(g) === slug)
  if (glossary) return { kind: 'glossary', glossary }
  const guide = guides.find((g) => g.subjectId === subject.id && slugOf(g) === slug)
  return guide ? { kind: 'guide', guide } : undefined
}
