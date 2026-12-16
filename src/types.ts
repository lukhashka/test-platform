// ─────────────────────────────────────────────────────────────
// Content contract. Produced by scripts/import-docx.mjs into
// src/content/generated/*.json, consumed by the app.
// IDs are stable content hashes, so progress survives re-imports.
// ─────────────────────────────────────────────────────────────

export interface Choice {
  id: string // stable within the question, e.g. "a", "b", ...
  text: string
  correct: boolean
}

/** Optional extras any question may carry (see QuestionExtras users in the quiz UI). */
export interface QuestionExtras {
  /** Why the answer is right; shown after answering. */
  explanation?: string
  /** For answers drafted without the lecturer's key: how sure the draft is. */
  confidence?: 'high' | 'medium' | 'low'
  /** External pages needed to solve the task, e.g. a block explorer for an address. Shown as buttons. */
  links?: { label: string; href: string }[]
  /** Small tag above the question, e.g. "Від помічника" for tasks not from the lecturer. */
  badge?: string
}

/** Pick all correct options ("(три правильні відповіді)"). */
export interface MultiQuestion extends QuestionExtras {
  id: string // "q_<hash>"
  kind: 'multi'
  number: number // number as printed in the source document
  prompt: string // without the "(N правильні відповіді)" hint
  expectedCount: number // how many choices are correct
  choices: Choice[]
}

/** Match left items to right items; `distractors` are extra right-side options. */
export interface MatchQuestion extends QuestionExtras {
  id: string
  kind: 'match'
  number: number
  prompt: string // e.g. "Встановіть відповідність між поняттями:"
  ordered: boolean // true for "Встановіть послідовність ..." tasks
  pairs: { id: string; left: string; right: string }[]
  distractors: string[]
}

/**
 * Fill in the blank: "Стаття ___ Міжнародного пакту …".
 * The sentence is `before` + gap + `after`; the learner types the missing text.
 */
export interface GapQuestion extends QuestionExtras {
  id: string
  kind: 'gap'
  number: number
  prompt: string // instruction, e.g. "Вставте пропущене слово"
  before: string // sentence text before the gap (may be "")
  after: string // sentence text after the gap (may be "")
  answers: string[] // accepted answers; answers[0] is the canonical one shown as "правильно"
  /** Exact match only (still case-insensitive, trimmed): no typo tolerance. For hashes, codes, addresses. */
  exact?: boolean
}

export type Question = MultiQuestion | MatchQuestion | GapQuestion

export interface TestSet {
  id: string // stable internal id, e.g. "hp-level-2" (progress is keyed by it)
  /** URL segment inside the subject, e.g. "testy-2-riven" (see src/lib/routes.ts). Absent = id. */
  slug?: string
  subjectId: string // e.g. "hospodarske-pravo"
  title: string // e.g. "Тести · ІІ рівень"
  level?: number
  source: string // source file name
  date?: string // ISO date from the file name, if any
  questions: Question[]
  /** True when the answers were drafted without the lecturer's key (show a warning). */
  unverified?: boolean
  /** Shown on the set page above the questions (plain text, may contain blank-line paragraphs). */
  intro?: string
}

export interface Term {
  id: string // "t_<hash>"
  term: string
  definition: string
  section: string
  /** Phrases underlined in the source (key words to remember), each a substring of definition. */
  keyPhrases?: string[]
}

export interface Glossary {
  id: string // e.g. "hp-terms"
  /** URL segment inside the subject, e.g. "terminy". Absent = id. */
  slug?: string
  subjectId: string
  title: string
  source: string
  sections: string[]
  terms: Term[]
}

export interface Subject {
  id: string
  /** First URL segment, e.g. "hospodarske-pravo". Absent = id. */
  slug?: string
  title: string
  emoji: string
  setIds: string[]
  glossaryIds: string[]
  /** Instruction / theory pages of the subject (see Guide). */
  guideIds?: string[]
}

/** A long-form instruction page (Markdown), e.g. "how to search a blockchain explorer". */
export interface Guide {
  id: string // e.g. "tsyfr-blockchain-guide"
  /** URL segment inside the subject, e.g. "instruktsiia-blokchein". Absent = id. */
  slug?: string
  subjectId: string
  title: string
  /** One line shown on cards. */
  summary?: string
  /** GitHub-flavoured Markdown subset: headings, paragraphs, lists, bold/italic, links, inline code, code blocks, tables, blockquotes, images by URL. */
  markdown: string
  /** Set ids this guide trains for (shown as "Перейти до тренажера" buttons). */
  practiceSetIds?: string[]
}

export interface ContentIndex {
  subjects: Subject[]
  sets: TestSet[]
  glossaries: Glossary[]
  guides: Guide[]
}

// ─────────────────────────────────────────────────────────────
// Progress model. Stored locally (localStorage) and synced to
// Supabase when the user is signed in.
// ─────────────────────────────────────────────────────────────

/**
 * Spaced-repetition state for one item (question id or term id).
 * Leitner boxes 0..5; see src/lib/srs.ts.
 */
export interface CardState {
  itemId: string
  setId: string // TestSet.id or Glossary.id the item belongs to
  box: number
  due: number // epoch ms when the item should be reviewed next
  seen: number
  correct: number
  wrong: number
  lastAt: number // epoch ms of last answer
  updatedAt: number // epoch ms; last-write-wins when merging
  /** ⭐ marked as difficult/important (absent = not starred; older data has no field). */
  starred?: boolean
}

export type Mode = 'practice' | 'exam' | 'review' | 'flashcards' | 'terms-quiz'

export interface AnswerLog {
  itemId: string
  correct: boolean // fully correct
  score: number // 0..1 partial credit
  at: number
  ms?: number // time spent on the item
  /** Engine-specific encoding of what the user picked (see src/features/quiz/engine.ts). */
  picked?: string[]
  /** "Retry" mode: how many checks it took (absent = 1). correct/score/picked are the FIRST try. */
  tries?: number
  /** The per-question timer ran out (logged as unanswered: score 0, picked = []). */
  timedOut?: boolean
  /** Re-asked at the end of the session ("repeat mistakes"); not counted in total/score. */
  repeat?: boolean
}

/** Options a session ran with, stored on its Attempt. Every field optional (older attempts have none). */
export interface AttemptConfig {
  feedback?: 'instant' | 'end'
  onWrong?: 'reveal' | 'retry' | 'on-demand'
  retries?: number
  minutes?: number // total time limit; 0 / absent = none
  questionSec?: number // per-question timer; 0 / absent = none
  source?: 'all' | 'wrong' | 'new' | 'starred'
  range?: [number, number] // source question numbers, inclusive; 0 = open end
  hints?: boolean
  partialCredit?: boolean
  repeatMistakes?: boolean
  allowBack?: boolean // exam
  passPercent?: number // exam; 0 / absent = no pass/fail verdict
  /** Built in "Свій тест"; setIds = the sets it mixed. */
  custom?: boolean
  setIds?: string[]
}

/** One finished (or abandoned) session. Append-only. */
export interface Attempt {
  id: string // uuid
  mode: Mode
  setId: string | null // null = mixed (e.g. review across all sets)
  startedAt: number
  finishedAt: number
  total: number
  correct: number
  score: number // 0..1 average
  durationSec: number
  answers: AnswerLog[]
  /** Session options (absent on older attempts). */
  config?: AttemptConfig
}

/** The five light palettes; dark mode has a single palette. See src/lib/theme.ts. */
export type LightTheme = 'lavender' | 'rose' | 'mint' | 'peach' | 'sky'

export interface Settings {
  // ── Appearance (owned by src/lib/theme.ts) ──
  theme: 'system' | 'light' | 'dark' // mode: system = follow the OS light/dark
  lightTheme: LightTheme // palette used whenever the mode resolves to light

  // ── Practice / exam (owned by src/features/quiz) ──
  shuffleQuestions: boolean
  shuffleChoices: boolean
  showHintCount: boolean // show "(обери 3)" in practice mode
  examMinutes: number // default exam duration
  examQuestionCount: number // 0 = all
  // Added later: may be missing in stored/synced settings and are filled from
  // DEFAULT_SETTINGS on load. The defaults reproduce the original behaviour.
  practiceQuestionCount: number // 0 = all
  termsQuestionCount: number // terms quiz; 0 = all
  practiceMinutes: number // total limit for practice / terms quiz; 0 = off
  questionSeconds: number // per-question timer; 0 = off
  showTimer: boolean // false = countdown hidden until the last minute
  feedbackMode: 'instant' | 'end' // practice: verdict after each answer / only on the result page
  wrongAnswerMode: 'reveal' | 'retry' | 'on-demand' // after a wrong answer (instant feedback)
  retryLimit: number // tries per question in 'retry' mode
  partialCredit: boolean // false = all-or-nothing scoring
  repeatMistakes: boolean // re-ask wrong items once at the end of the session
  autoAdvanceMs: number // next question after a correct answer; 0 = off
  examAllowBack: boolean
  examPassPercent: number // 0 = no pass/fail verdict
  examConfirmSubmit: boolean // always confirm (otherwise only when questions are unanswered)
  vibration: boolean
  practiceSetupScreen: boolean // start sheet before practice

  // ── Profile ──
  dailyGoal: number // answers per day
  displayName: string
}

export interface ProgressState {
  version: 1
  cards: Record<string, CardState>
  attempts: Attempt[]
  settings: Settings
  settingsUpdatedAt: number
}
