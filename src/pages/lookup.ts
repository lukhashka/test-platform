import { content, getGlossary, getSet } from '../content'
import type { Question, TestSet } from '../types'

/** One-line text of a question for lists (matching tasks show their left items). */
export function questionText(q: Question): string {
  if (q.kind === 'multi') return q.prompt
  return `${q.prompt} ${q.pairs.map((p) => p.left).join(' · ')}`
}

/** Everything searchable in a question: prompt, options, pairs. */
export function questionSearchText(q: Question): string {
  const parts = q.kind === 'multi' ? q.choices.map((c) => c.text) : q.pairs.flatMap((p) => [p.left, p.right])
  return [q.prompt, ...parts].join(' ').toLowerCase()
}

export const questionById = new Map<string, { question: Question; set: TestSet }>()
for (const set of content.sets) for (const question of set.questions) questionById.set(question.id, { question, set })

export const questionIds: ReadonlySet<string> = new Set(questionById.keys())

/** Title of a test set or glossary, or a fallback for mixed attempts. */
export function sourceTitle(id: string | null): string {
  if (!id) return 'Усі теми'
  return getSet(id)?.title ?? getGlossary(id)?.title ?? 'Видалений матеріал'
}
