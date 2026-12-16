import type {
  AnswerLog,
  Attempt,
  AttemptConfig,
  CardState,
  ContentIndex,
  GapQuestion,
  MatchQuestion,
  Mode,
  MultiQuestion,
  Question,
  Term,
} from '../../types'
import { MASTERED_BOX, cardStatus, isDue } from '../../lib/srs'

// ─────────────────────────────────────────────────────────────
// Pure quiz logic: randomness, session building, grading and the
// `AnswerLog.picked` encoding. No React, no store access.
//
// `picked` encoding (what AttemptResultPage decodes):
//   multi  → the chosen Choice ids, e.g. ["a", "c"]
//   match  → one "<pairId>=<rightKey>" per answered left item, where
//            rightKey is a pair id (that pair's right text) or "d<i>"
//            (distractors[i]), e.g. ["p1=p2", "p2=d0"]
//   gap    → [the typed text, trimmed]  (re-graded with gradeGap on the result page)
//   term   → [chosen Term id]  (single choice; correct iff it is the item's id)
//   flashcards → omitted (`correct` already says "knew it")
// Unanswered items (exam) are logged with picked = [].
// ─────────────────────────────────────────────────────────────

// ── Randomness ───────────────────────────────────────────────

export type Rng = () => number

/** Deterministic PRNG (mulberry32) for reproducible shuffles in tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fisher–Yates; returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ── Session items ────────────────────────────────────────────

export type TermDirection = 'def-to-term' | 'term-to-def'

/** One right-side option of a match question; `key` is what `picked` stores. */
export interface RightOption {
  key: string
  text: string
}

export type SessionItem =
  | { type: 'multi'; setId: string; question: MultiQuestion; order: string[] }
  | { type: 'match'; setId: string; question: MatchQuestion; rightOptions: RightOption[] }
  | { type: 'gap'; setId: string; question: GapQuestion }
  | { type: 'term'; setId: string; term: Term; direction: TermDirection; options: Term[] }

export const itemIdOf = (item: SessionItem) => (item.type === 'term' ? item.term.id : item.question.id)

/**
 * Stable (unshuffled) right-side options: pair rights, then distractors.
 * Identical texts (e.g. two acts both "1966 р.") are shown once; grading
 * compares text, so either pair accepts that option.
 */
export function rightOptionsOf(q: MatchQuestion): RightOption[] {
  const seen = new Set<string>()
  return allRightOptions(q).filter((o) => !seen.has(o.text) && !!seen.add(o.text))
}

function allRightOptions(q: MatchQuestion): RightOption[] {
  return [
    ...q.pairs.map((p) => ({ key: p.id, text: p.right })),
    ...q.distractors.map((text, i) => ({ key: `d${i}`, text })),
  ]
}

/** Text behind any key, including a duplicate that the option list hides (old attempts). */
export function rightTextOf(q: MatchQuestion, key: string): string | undefined {
  return allRightOptions(q).find((o) => o.key === key)?.text
}

/**
 * Freeze the presentation of a question for a session. Right-side
 * match options are always shuffled (in source order they would give
 * the answer away); multi choices only when `shuffleChoices`.
 */
export function prepareQuestion(
  q: Question,
  setId: string,
  opts: { shuffleChoices: boolean; rng?: Rng },
): SessionItem {
  const rng = opts.rng ?? Math.random
  if (q.kind === 'match') return { type: 'match', setId, question: q, rightOptions: shuffle(rightOptionsOf(q), rng) }
  if (q.kind === 'gap') return { type: 'gap', setId, question: q }
  const ids = q.choices.map((c) => c.id)
  return { type: 'multi', setId, question: q, order: opts.shuffleChoices ? shuffle(ids, rng) : ids }
}

export function prepareTerm(
  term: Term,
  setId: string,
  pool: readonly Term[],
  direction: TermDirection,
  rng: Rng = Math.random,
): SessionItem {
  const options = shuffle([term, ...pickDistractors(term, pool, 3, rng)], rng)
  return { type: 'term', setId, term, direction, options }
}

// ── Answers & grading ────────────────────────────────────────

export type Answer =
  | { type: 'multi'; picked: string[] }
  | { type: 'match'; links: Record<string, string> } // pairId -> RightOption.key
  | { type: 'gap'; text: string }
  | { type: 'term'; picked: string | null }

export function emptyAnswer(item: SessionItem): Answer {
  if (item.type === 'multi') return { type: 'multi', picked: [] }
  if (item.type === 'match') return { type: 'match', links: {} }
  if (item.type === 'gap') return { type: 'gap', text: '' }
  return { type: 'term', picked: null }
}

export function isAnswered(a: Answer): boolean {
  if (a.type === 'multi') return a.picked.length > 0
  if (a.type === 'match') return Object.keys(a.links).length > 0
  if (a.type === 'gap') return a.text.trim() !== ''
  return a.picked !== null
}

export const toggleId = (ids: readonly string[], id: string) =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]

/** Keyboard shortcut: option N toggles (multi) or picks (term); null when not applicable. */
export function selectOption(item: SessionItem, answer: Answer, index: number): Answer | null {
  if (item.type === 'multi' && answer.type === 'multi') {
    const id = item.order[index]
    return id ? { type: 'multi', picked: toggleId(answer.picked, id) } : null
  }
  if (item.type === 'term') {
    const option = item.options[index]
    return option ? { type: 'term', picked: option.id } : null
  }
  return null
}

export interface Grade {
  correct: boolean // fully correct
  score: number // 0..1
  hits: number // correctly picked choices / matched pairs
  of: number // what a perfect answer would hit
  extra: number // wrongly picked choices (multi only)
  /** Gap only: accepted with a small spelling slip (feedback shows the right spelling). */
  typo?: boolean
  /** Gap only: the accepted answer that matched, else the canonical one (answers[0]). */
  expected?: string
}

/** Fully correct iff picked set == correct set; partial = max(0, (hits − extra) / expectedCount). */
export function gradeMulti(q: MultiQuestion, picked: readonly string[]): Grade {
  const correctIds = new Set(q.choices.filter((c) => c.correct).map((c) => c.id))
  const chosen = new Set(picked)
  let hits = 0
  let extra = 0
  for (const id of chosen) {
    if (correctIds.has(id)) hits++
    else extra++
  }
  const of = q.expectedCount > 0 ? q.expectedCount : correctIds.size
  const correct = extra === 0 && hits === correctIds.size
  const score = correct ? 1 : of > 0 ? Math.min(1, Math.max(0, (hits - extra) / of)) : 0
  return { correct, score, hits, of, extra }
}

/** A link counts when the chosen right text equals the pair's right text (duplicates are fine). */
export function gradeMatch(q: MatchQuestion, links: Readonly<Record<string, string>>): Grade {
  const of = q.pairs.length
  const hits = q.pairs.filter((p) => {
    const key = links[p.id]
    return key !== undefined && rightTextOf(q, key) === p.right
  }).length
  return { correct: of > 0 && hits === of, score: of > 0 ? hits / of : 0, hits, of, extra: 0 }
}

export function gradeTerm(termId: string, picked: string | null): Grade {
  const correct = picked === termId
  return { correct, score: correct ? 1 : 0, hits: correct ? 1 : 0, of: 1, extra: 0 }
}

// ── Gap (fill in the blank) ──

const APOSTROPHES = /['’ʼ`‘ʹ′]/g
const DASHES = /[‐‑‒–—―−]/g
const EDGE_JUNK = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu
/** Latin letters that look like Cyrillic ones (a mixed keyboard layout must not fail an answer). */
const HOMOGLYPHS: Record<string, string> = { a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у' }

/** Canonical form for comparing typed answers: case, apostrophes, dashes, quotes, spaces. */
export function normalizeGap(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(DASHES, '-')
    .replace(/[aceiopxy]/g, (ch) => HOMOGLYPHS[ch])
    .replace(EDGE_JUNK, '')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
}

const DIGITS_ONLY = /^\d+$/
const stripZeros = (d: string) => d.replace(/^0+(?=\d)/, '')

/** A numeric gap ("Стаття ___"): the canonical answer is a number. Exact gaps (hashes, codes) never are. */
export const isNumericGap = (q: GapQuestion) => !q.exact && DIGITS_ONLY.test(normalizeGap(q.answers[0] ?? ''))

/** Form compared for `exact` gaps: only trimmed and lower-cased (no folding, digits or typos). */
const exactForm = (s: string) => s.normalize('NFC').trim().toLowerCase()

/** Damerau–Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const A = [...a]
  const B = [...b]
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) => [i, ...Array<number>(B.length).fill(0)])
  for (let j = 1; j <= B.length; j++) d[0][j] = j
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[A.length][B.length]
}

/** Spelling slips allowed for an answer of this (normalised) length. */
const typoBudget = (len: number) => (len >= 10 ? 2 : len >= 5 ? 1 : 0)

/**
 * Typed answer vs the accepted ones. Numbers compare digits only
 * ("ст. 26", "26-й" → 26; "126" is wrong; no typo tolerance). Text
 * compares normalised forms; a near miss (1 edit from 5 letters, 2 from
 * 10) still counts, flagged `typo` so feedback shows the right spelling.
 * `exact` gaps (hashes, codes) accept only the same text, ignoring case
 * and surrounding spaces.
 */
export function gradeGap(q: GapQuestion, text: string): Grade {
  const verdict = (correct: boolean, expected: string, typo = false): Grade => ({
    correct,
    score: correct ? 1 : 0,
    hits: correct ? 1 : 0,
    of: 1,
    extra: 0,
    expected,
    ...(typo ? { typo } : {}),
  })
  const canonical = q.answers[0] ?? ''
  if (q.exact) {
    const typedExact = exactForm(text)
    const hit = typedExact ? q.answers.find((a) => exactForm(a) === typedExact) : undefined
    return hit !== undefined ? verdict(true, hit) : verdict(false, canonical)
  }
  const typed = normalizeGap(text)
  if (!typed) return verdict(false, canonical)
  const numbers = typed.match(/\d+/g) ?? []
  let near: string | null = null
  for (const answer of q.answers) {
    const want = normalizeGap(answer)
    if (!want) continue
    if (DIGITS_ONLY.test(want)) {
      if (numbers.length === 1 && stripZeros(numbers[0]) === stripZeros(want)) return verdict(true, answer)
      continue
    }
    if (typed === want) return verdict(true, answer)
    if (near === null && editDistance(typed, want) <= typoBudget([...want].length)) near = answer
  }
  return near !== null ? verdict(true, near, true) : verdict(false, canonical)
}

/** The sentence with the gap filled (default: a blank line), e.g. for lists and titles. */
export const gapSentence = (q: GapQuestion, fill = '___') => [q.before, fill, q.after].filter(Boolean).join(' ').replace(/\s+([.,;:!?»)])/g, '$1')

export function grade(item: SessionItem, answer: Answer): Grade {
  if (item.type === 'multi') return gradeMulti(item.question, answer.type === 'multi' ? answer.picked : [])
  if (item.type === 'match') return gradeMatch(item.question, answer.type === 'match' ? answer.links : {})
  if (item.type === 'gap') return gradeGap(item.question, answer.type === 'gap' ? answer.text : '')
  return gradeTerm(item.term.id, answer.type === 'term' ? answer.picked : null)
}

export function encodePicked(answer: Answer): string[] {
  if (answer.type === 'multi') return [...answer.picked]
  if (answer.type === 'match') return Object.entries(answer.links).map(([pairId, key]) => `${pairId}=${key}`)
  if (answer.type === 'gap') return answer.text.trim() ? [answer.text.trim()] : []
  return answer.picked === null ? [] : [answer.picked]
}

export function decodeMatch(picked: readonly string[] = []): Record<string, string> {
  const links: Record<string, string> = {}
  for (const entry of picked) {
    const at = entry.indexOf('=')
    if (at > 0) links[entry.slice(0, at)] = entry.slice(at + 1)
  }
  return links
}

/** The typed text back from `picked` ('' when unanswered). */
export const decodeGap = (picked: readonly string[] = []) => picked[0] ?? ''

/** Points for a grade: partial credit, or strict all-or-nothing. */
export const scoreOf = (g: Grade, partialCredit = true) => (partialCredit ? g.score : g.correct ? 1 : 0)

export function toAnswerLog(item: SessionItem, answer: Answer, at: number, ms?: number, partialCredit = true): AnswerLog {
  const g = grade(item, answer)
  return { itemId: itemIdOf(item), correct: g.correct, score: scoreOf(g, partialCredit), at, ms, picked: encodePicked(answer) }
}

/** The per-question timer ran out: counts as unanswered. */
export function timeoutLog(item: SessionItem, at: number, ms?: number): AnswerLog {
  return { itemId: itemIdOf(item), correct: false, score: 0, at, ms, picked: [], timedOut: true }
}

export type WrongMode = 'reveal' | 'retry' | 'on-demand'

export interface TryResult {
  /** What gets logged: always the FIRST try's verdict/picked; `tries` counts the checks. */
  log: AnswerLog
  /** Grade of the answer just checked (what the feedback shows). */
  grade: Grade
  /** No more tries for this item: the log is final. */
  done: boolean
  /** This was the first check of the item (record it in spaced repetition). */
  first: boolean
}

/**
 * One "Перевірити" press. In 'retry' mode a wrong answer may be changed and
 * checked again up to `retries` checks in total; the score is still the
 * first try's (so retries never inflate results), the log only counts them.
 */
export function checkTry(
  item: SessionItem,
  answer: Answer,
  prev: AnswerLog | null,
  opts: { onWrong: WrongMode; retries: number; partialCredit: boolean; at: number; ms?: number },
): TryResult {
  const g = grade(item, answer)
  const first = prev === null
  const tries = first ? 1 : (prev.tries ?? 1) + 1
  const base = first ? toAnswerLog(item, answer, opts.at, opts.ms, opts.partialCredit) : { ...prev, ms: opts.ms ?? prev.ms }
  const log = tries > 1 ? { ...base, tries } : base
  const done = g.correct || opts.onWrong !== 'retry' || tries >= Math.max(1, opts.retries)
  return { log, grade: g, done, first }
}

/** A queued item; `repeat` = re-asked at the end because it went wrong the first time. */
export interface QueueEntry {
  item: SessionItem
  repeat: boolean
}

export const toQueue = (items: readonly SessionItem[]): QueueEntry[] => items.map((item) => ({ item, repeat: false }))

/** "Repeat mistakes": a wrong (or timed-out) first-round item goes to the end of the queue, once. */
export function requeue(queue: readonly QueueEntry[], entry: QueueEntry, log: AnswerLog, repeatMistakes: boolean): QueueEntry[] {
  if (!repeatMistakes || entry.repeat || log.correct) return queue.slice()
  return [...queue, { item: entry.item, repeat: true }]
}

/**
 * `total` may exceed the answers (exam: unanswered count as 0). Repeated
 * items (`repeat: true`) are kept in `answers` but not counted.
 */
export function buildAttempt(input: {
  id: string
  mode: Mode
  setId: string | null
  startedAt: number
  finishedAt: number
  answers: AnswerLog[]
  total?: number
  config?: AttemptConfig
}): Attempt {
  const counted = input.answers.filter((a) => !a.repeat)
  const total = input.total ?? counted.length
  const sum = counted.reduce((s, a) => s + a.score, 0)
  return {
    id: input.id,
    mode: input.mode,
    setId: input.setId,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    total,
    correct: counted.filter((a) => a.correct).length,
    score: total > 0 ? sum / total : 0,
    durationSec: Math.max(0, Math.round((input.finishedAt - input.startedAt) / 1000)),
    answers: input.answers,
    ...(input.config ? { config: input.config } : {}),
  }
}

/** Score 0..1 → points out of 100. */
export const toPoints = (score: number) => Math.round(score * 100)

/** Pass / fail against the attempt's threshold; null when it had none. */
export function passed(attempt: Pick<Attempt, 'score' | 'config'>): boolean | null {
  const pct = attempt.config?.passPercent ?? 0
  return pct > 0 ? toPoints(attempt.score) >= pct : null
}

// ── Queues ───────────────────────────────────────────────────

/** Answered wrong at least once and not yet mastered. */
export const isStruggling = (card: CardState | undefined) => !!card && card.wrong > 0 && card.box < MASTERED_BOX

/** Where the questions of a session come from. */
export type SourceFilter = 'all' | 'wrong' | 'new' | 'starred'

export function matchesSource(card: CardState | undefined, source: SourceFilter): boolean {
  switch (source) {
    case 'wrong':
      return isStruggling(card)
    case 'new':
      return cardStatus(card) === 'new'
    case 'starred':
      return !!card?.starred
    default:
      return true
  }
}

/** Source number within [from, to]; 0 = open end. */
export const inRange = (n: number, from: number, to: number) => (!(from > 0) || n >= from) && (!(to > 0) || n <= to)

export interface PracticeFilter {
  only?: Exclude<SourceFilter, 'all'>
  ids?: string[]
  /** Source numbers ("№"), inclusive; 0 = open end. */
  from?: number
  to?: number
}

/** Filter a set's questions for practice; `ids` keeps the given order. */
export function selectQuestions(
  questions: readonly Question[],
  cards: Readonly<Record<string, CardState>>,
  filter: PracticeFilter,
): Question[] {
  let out: Question[] = questions.slice()
  if (filter.ids?.length) {
    const byId = new Map(questions.map((q) => [q.id, q]))
    out = filter.ids.flatMap((id) => byId.get(id) ?? [])
  }
  if (filter.only) out = out.filter((q) => matchesSource(cards[q.id], filter.only!))
  if (filter.from || filter.to) out = out.filter((q) => inRange(q.number, filter.from ?? 0, filter.to ?? 0))
  return out
}

/** Random subset for an exam; count <= 0 or >= length means all (still shuffled). */
export function pickExamQuestions<T>(questions: readonly T[], count: number, rng: Rng = Math.random): T[] {
  const all = shuffle(questions, rng)
  return count > 0 ? all.slice(0, count) : all
}

/**
 * Order and trim a pool: shuffled → the first `count` of a shuffle;
 * document order → a random subset of `count`, kept in document order.
 */
export function orderAndTrim<T>(items: readonly T[], count: number, shuffled: boolean, rng: Rng = Math.random): T[] {
  if (shuffled) return pickExamQuestions(items, count, rng)
  if (count <= 0 || count >= items.length) return items.slice()
  const keep = new Set(shuffle(items.map((_, i) => i), rng).slice(0, count))
  return items.filter((_, i) => keep.has(i))
}

export interface ReviewRef {
  itemId: string
  setId: string // TestSet.id or Glossary.id
  kind: 'question' | 'term'
}

export const REVIEW_LIMIT = 20

function contentRefs(content: ContentIndex, setId?: string): Map<string, ReviewRef> {
  const refs = new Map<string, ReviewRef>()
  for (const s of content.sets) {
    if (setId && s.id !== setId) continue
    for (const q of s.questions) refs.set(q.id, { itemId: q.id, setId: s.id, kind: 'question' })
  }
  for (const g of content.glossaries) {
    if (setId && g.id !== setId) continue
    for (const t of g.terms) refs.set(t.id, { itemId: t.id, setId: g.id, kind: 'term' })
  }
  return refs
}

/**
 * Spaced-repetition queue: due cards first (most overdue first), then
 * struggling cards that are not due yet (lowest box, most wrong first).
 * Only items still present in content; optionally one set/glossary.
 */
export function buildReviewQueue(
  content: ContentIndex,
  cards: Readonly<Record<string, CardState>>,
  opts: { setId?: string; now?: number; limit?: number } = {},
): ReviewRef[] {
  const now = opts.now ?? Date.now()
  const refs = contentRefs(content, opts.setId)
  const known = Object.values(cards).filter((c) => refs.has(c.itemId))
  const due = known.filter((c) => isDue(c, now)).sort((a, b) => a.due - b.due)
  const struggling = known
    .filter((c) => !isDue(c, now) && isStruggling(c))
    .sort((a, b) => a.box - b.box || b.wrong - a.wrong || a.due - b.due)
  return [...due, ...struggling].slice(0, opts.limit ?? REVIEW_LIMIT).map((c) => refs.get(c.itemId)!)
}

/** When the next card becomes due (null if nothing has been studied). */
export function nextDueAt(
  content: ContentIndex,
  cards: Readonly<Record<string, CardState>>,
  setId?: string,
): number | null {
  const refs = contentRefs(content, setId)
  let next: number | null = null
  for (const c of Object.values(cards)) {
    if (c.seen > 0 && refs.has(c.itemId) && (next === null || c.due < next)) next = c.due
  }
  return next
}

// ── Terms: distractors & key phrases ─────────────────────────

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Crude stems (first 5 letters of words with 3+ letters): good enough for Ukrainian inflection. */
const stems = (s: string) => new Set(normalize(s).split(' ').filter((w) => w.length >= 3).map((w) => w.slice(0, 5)))

/** Same or nearly the same term/definition — would make a confusing distractor. */
export function nearDuplicate(a: Term, b: Term): boolean {
  // padded with spaces so containment means whole words ("санація" ⊂ "санація боржника", not "банк" ⊂ "банкрутство")
  const ta = ` ${normalize(a.term)} `
  const tb = ` ${normalize(b.term)} `
  if (!ta.trim() || !tb.trim() || ta.includes(tb) || tb.includes(ta)) return true
  if (normalize(a.definition) === normalize(b.definition)) return true
  const sa = stems(a.term)
  const sb = stems(b.term)
  const common = [...sa].filter((x) => sb.has(x)).length
  const union = sa.size + sb.size - common
  return union > 0 && common / union >= 0.6
}

/** Distractors for a term: same section first, then others; never near-duplicates. */
export function pickDistractors(target: Term, pool: readonly Term[], count = 3, rng: Rng = Math.random): Term[] {
  const others = pool.filter((t) => t.id !== target.id)
  const candidates = [
    ...shuffle(
      others.filter((t) => t.section === target.section),
      rng,
    ),
    ...shuffle(
      others.filter((t) => t.section !== target.section),
      rng,
    ),
  ]
  const picked: Term[] = []
  for (const t of candidates) {
    if (picked.length >= count) break
    if (nearDuplicate(t, target) || picked.some((p) => nearDuplicate(p, t))) continue
    picked.push(t)
  }
  return picked
}

export interface TextPart {
  text: string
  key: boolean
}

const WORD_CHAR = /[\p{L}\p{N}'’ʼ]/u
const isWordChar = (ch: string | undefined) => ch !== undefined && WORD_CHAR.test(ch)

/** First case-insensitive occurrence of `phrase` that starts and ends on word boundaries. */
function findWholeWord(lower: string, phrase: string): number {
  for (let at = lower.indexOf(phrase); at !== -1; at = lower.indexOf(phrase, at + 1)) {
    if (!isWordChar(lower[at - 1]) && !isWordChar(lower[at + phrase.length])) return at
  }
  return -1
}

/**
 * Split text into plain / key-phrase parts. Each phrase is marked once
 * (first whole-word occurrence, case-insensitive) so short phrases like
 * "5" or "дії" never light up inside other words or all over the text.
 */
export function highlightParts(text: string, phrases: readonly string[] = []): TextPart[] {
  const lower = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const phrase of phrases) {
    const p = phrase.trim().toLowerCase()
    const at = p ? findWholeWord(lower, p) : -1
    if (at !== -1) ranges.push([at, at + p.length])
  }
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([...r])
  }
  const parts: TextPart[] = []
  let pos = 0
  for (const [start, end] of merged) {
    if (start > pos) parts.push({ text: text.slice(pos, start), key: false })
    parts.push({ text: text.slice(start, end), key: true })
    pos = end
  }
  if (pos < text.length) parts.push({ text: text.slice(pos), key: false })
  return parts
}
