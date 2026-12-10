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

/** Pick all correct options ("(три правильні відповіді)"). */
export interface MultiQuestion {
  id: string // "q_<hash>"
  kind: 'multi'
  number: number // number as printed in the source document
  prompt: string // without the "(N правильні відповіді)" hint
  expectedCount: number // how many choices are correct
  choices: Choice[]
}

/** Match left items to right items; `distractors` are extra right-side options. */
export interface MatchQuestion {
  id: string
  kind: 'match'
  number: number
  prompt: string // e.g. "Встановіть відповідність між поняттями:"
  ordered: boolean // true for "Встановіть послідовність ..." tasks
  pairs: { id: string; left: string; right: string }[]
  distractors: string[]
}

export type Question = MultiQuestion | MatchQuestion

export interface TestSet {
  id: string // slug, e.g. "hp-level-2"
  subjectId: string // e.g. "hospodarske-pravo"
  title: string // e.g. "Тести · ІІ рівень"
  level?: number
  source: string // source file name
  date?: string // ISO date from the file name, if any
  questions: Question[]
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
  subjectId: string
  title: string
  source: string
  sections: string[]
  terms: Term[]
}

export interface Subject {
  id: string
  title: string
  emoji: string
  setIds: string[]
  glossaryIds: string[]
}

export interface ContentIndex {
  subjects: Subject[]
  sets: TestSet[]
  glossaries: Glossary[]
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
