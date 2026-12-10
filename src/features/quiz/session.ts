import type { AttemptConfig, CardState, Mode, Question, Settings, Term, TestSet } from '../../types'
import { DEFAULT_SETTINGS } from '../../lib/store'
import { matchesSource, orderAndTrim, prepareQuestion, selectQuestions } from './engine'
import type { Rng, SessionItem, SourceFilter, WrongMode } from './engine'
import { plural } from './format'

// ─────────────────────────────────────────────────────────────
// Per-session options: defaults come from Settings (practice block),
// the start sheet edits a copy, "Запам'ятати як типові" writes it back,
// and a compact AttemptConfig is stored on the attempt. Pure, no React.
// ─────────────────────────────────────────────────────────────

export type FeedbackMode = 'instant' | 'end'

/** Which start sheet: practice (also "Свій тест" as practice), exam, terms quiz. */
export type SessionKind = 'practice' | 'exam' | 'terms'

export interface SessionConfig {
  count: number // 0 = all
  shuffleQuestions: boolean
  shuffleChoices: boolean
  source: SourceFilter
  rangeFrom: number // source number, 0 = open
  rangeTo: number
  feedback: FeedbackMode // exam: always 'end'
  onWrong: WrongMode
  retries: number
  minutes: number // total limit, 0 = none
  questionSec: number // per question, 0 = none
  showTimer: boolean
  showHintCount: boolean
  partialCredit: boolean
  repeatMistakes: boolean
  autoAdvanceMs: number
  allowBack: boolean // exam
  passPercent: number // exam, 0 = none
  confirmSubmit: boolean // exam
  vibrate: boolean
}

// Choices offered in the UI (and used to sanitise stored values).
export const MINUTE_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60, 90]
export const QUESTION_SECONDS = [0, 30, 45, 60, 90]
export const AUTO_ADVANCE_MS = [0, 1000, 2000]
export const RETRY_OPTIONS = [2, 3, 5]
export const PASS_OPTIONS = [0, 50, 60, 70, 75, 80, 90]
export const COUNT_PRESETS = [10, 20, 30]

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback
const nonNeg = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)

/** Defaults for a new session from (possibly old / partial) settings. */
export function sessionConfigFrom(raw: Partial<Settings>, kind: SessionKind, source: SourceFilter = 'all'): SessionConfig {
  const s = { ...DEFAULT_SETTINGS, ...raw }
  const d = DEFAULT_SETTINGS
  const exam = kind === 'exam'
  return {
    count: nonNeg(exam ? s.examQuestionCount : kind === 'terms' ? s.termsQuestionCount : s.practiceQuestionCount, 0),
    shuffleQuestions: bool(s.shuffleQuestions, d.shuffleQuestions),
    shuffleChoices: bool(s.shuffleChoices, d.shuffleChoices),
    source,
    rangeFrom: 0,
    rangeTo: 0,
    feedback: exam ? 'end' : oneOf<FeedbackMode>(s.feedbackMode, ['instant', 'end'], 'instant'),
    onWrong: oneOf<WrongMode>(s.wrongAnswerMode, ['reveal', 'retry', 'on-demand'], 'reveal'),
    retries: Math.max(2, nonNeg(s.retryLimit, d.retryLimit)),
    minutes: nonNeg(exam ? s.examMinutes : s.practiceMinutes, exam ? d.examMinutes : 0),
    questionSec: nonNeg(s.questionSeconds, 0),
    showTimer: bool(s.showTimer, true),
    showHintCount: kind === 'terms' ? false : bool(s.showHintCount, d.showHintCount),
    partialCredit: bool(s.partialCredit, true),
    repeatMistakes: exam ? false : bool(s.repeatMistakes, false),
    autoAdvanceMs: nonNeg(s.autoAdvanceMs, 0),
    allowBack: bool(s.examAllowBack, true),
    passPercent: Math.min(100, nonNeg(s.examPassPercent, 0)),
    confirmSubmit: bool(s.examConfirmSubmit, false),
    vibrate: bool(s.vibration, false),
  }
}

/** "Запам'ятати як типові": what a session's options write back to Settings (source/range stay per session). */
export function settingsPatchFrom(c: SessionConfig, kind: SessionKind): Partial<Settings> {
  const shared: Partial<Settings> = {
    shuffleQuestions: c.shuffleQuestions,
    questionSeconds: c.questionSec,
    showTimer: c.showTimer,
    vibration: c.vibrate,
  }
  if (kind === 'exam') {
    return {
      ...shared,
      shuffleChoices: c.shuffleChoices,
      showHintCount: c.showHintCount,
      partialCredit: c.partialCredit,
      examQuestionCount: c.count,
      examMinutes: c.minutes,
      examAllowBack: c.allowBack,
      examPassPercent: c.passPercent,
      examConfirmSubmit: c.confirmSubmit,
    }
  }
  const instant: Partial<Settings> = {
    ...shared,
    practiceMinutes: c.minutes,
    feedbackMode: c.feedback,
    wrongAnswerMode: c.onWrong,
    retryLimit: c.retries,
    repeatMistakes: c.repeatMistakes,
    autoAdvanceMs: c.autoAdvanceMs,
  }
  if (kind === 'terms') return { ...instant, termsQuestionCount: c.count }
  return {
    ...instant,
    shuffleChoices: c.shuffleChoices,
    showHintCount: c.showHintCount,
    partialCredit: c.partialCredit,
    practiceQuestionCount: c.count,
  }
}

/** What is stored on the attempt (only what applies to that kind of session). */
export function attemptConfigOf(c: SessionConfig, kind: SessionKind, extra: AttemptConfig = {}): AttemptConfig {
  const out: AttemptConfig = { minutes: c.minutes, questionSec: c.questionSec, source: c.source }
  if (c.rangeFrom > 0 || c.rangeTo > 0) out.range = [c.rangeFrom, c.rangeTo]
  if (kind !== 'terms') {
    out.hints = c.showHintCount
    out.partialCredit = c.partialCredit
  }
  if (kind === 'exam') {
    out.allowBack = c.allowBack && c.questionSec === 0
    out.passPercent = c.passPercent
  } else {
    out.feedback = c.feedback
    out.repeatMistakes = c.repeatMistakes
    if (c.feedback === 'instant') {
      out.onWrong = c.onWrong
      if (c.onWrong === 'retry') out.retries = c.retries
    }
  }
  return { ...out, ...extra }
}

export const SOURCE_LABELS: Record<SourceFilter, string> = {
  all: 'Усі',
  wrong: 'Помилки',
  new: 'Нові',
  starred: '⭐ Позначені',
}

/**
 * Short human summary of a session's options for the result page,
 * e.g. ["без підказок", "20 хв"]. Only what differs from the plain
 * defaults (an exam always shows its time). Empty for older attempts.
 */
export function describeConfig(c: AttemptConfig | undefined, mode: Mode): string[] {
  if (!c) return []
  const out: string[] = []
  if (c.custom) out.push(c.setIds && c.setIds.length > 1 ? `${c.setIds.length} ${plural(c.setIds.length, ['тест', 'тести', 'тестів'])}` : 'свій тест')
  if (c.source && c.source !== 'all') out.push(c.source === 'starred' ? '⭐ позначені' : `лише ${SOURCE_LABELS[c.source].toLowerCase()}`)
  if (c.range) {
    const [from, to] = c.range
    out.push(from && to ? `№${from}–${to}` : from ? `від №${from}` : `до №${to}`)
  }
  if (c.feedback === 'end' && mode !== 'exam') out.push('відповіді в кінці')
  if (c.onWrong === 'retry') out.push(`до ${c.retries ?? 2} спроб`)
  if (c.onWrong === 'on-demand') out.push('відповідь на вимогу')
  if (c.hints === false) out.push('без підказок')
  if (c.partialCredit === false) out.push('без часткових балів')
  if (c.minutes) out.push(`${c.minutes} хв`)
  else if (mode === 'exam' && c.minutes === 0) out.push('без обмеження часу')
  if (c.questionSec) out.push(`${c.questionSec} с на питання`)
  if (c.repeatMistakes) out.push('повтор помилок')
  if (mode === 'exam' && c.allowBack === false) out.push('без повернення')
  if (c.passPercent) out.push(`прохідний бал ${c.passPercent}`)
  return out
}

// ── Building a session from content ──────────────────────────

export interface PooledQuestion {
  set: TestSet
  question: Question
}

/** Questions of some sets matching the source filter and number range (document order, set by set). */
export function questionPool(
  sets: readonly TestSet[],
  cards: Readonly<Record<string, CardState>>,
  c: Pick<SessionConfig, 'source' | 'rangeFrom' | 'rangeTo'>,
  ids?: string[],
): PooledQuestion[] {
  const filter = { only: c.source === 'all' ? undefined : c.source, ids, from: c.rangeFrom, to: c.rangeTo }
  return sets.flatMap((set) => selectQuestions(set.questions, cards, filter).map((question) => ({ set, question })))
}

/** How many questions each source filter would give (same range). */
export function sourceCounts(
  sets: readonly TestSet[],
  cards: Readonly<Record<string, CardState>>,
  c: Pick<SessionConfig, 'rangeFrom' | 'rangeTo'>,
): Record<SourceFilter, number> {
  const count = (source: SourceFilter) => questionPool(sets, cards, { ...c, source }).length
  return { all: count('all'), wrong: count('wrong'), new: count('new'), starred: count('starred') }
}

/** Session items: filter → order/trim (explicit `ids` keep their order, untrimmed) → freeze presentation. */
export function buildQuestionItems(
  sets: readonly TestSet[],
  cards: Readonly<Record<string, CardState>>,
  c: SessionConfig,
  ids?: string[],
  rng: Rng = Math.random,
): SessionItem[] {
  const pool = questionPool(sets, cards, c, ids)
  const chosen = ids?.length ? pool : orderAndTrim(pool, c.count, c.shuffleQuestions, rng)
  return chosen.map(({ set, question }) => prepareQuestion(question, set.id, { shuffleChoices: c.shuffleChoices, rng }))
}

/** Terms matching the source filter. */
export const termPool = (terms: readonly Term[], cards: Readonly<Record<string, CardState>>, source: SourceFilter) =>
  terms.filter((t) => matchesSource(cards[t.id], source))

export function termSourceCounts(terms: readonly Term[], cards: Readonly<Record<string, CardState>>): Record<SourceFilter, number> {
  const count = (s: SourceFilter) => termPool(terms, cards, s).length
  return { all: terms.length, wrong: count('wrong'), new: count('new'), starred: count('starred') }
}
