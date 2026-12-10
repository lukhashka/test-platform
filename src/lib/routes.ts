// ─────────────────────────────────────────────────────────────
// The ONLY place that knows what URLs look like. Every Link / navigate()
// in the app must build its path here, so the URL scheme can change
// without touching pages. Builders take ids; subject-scoped URLs (if any)
// look the subject up from content themselves.
// ─────────────────────────────────────────────────────────────

function withQuery(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v) params.set(k, v)
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export interface PracticeQuery {
  only?: 'wrong' | 'new'
  ids?: string[]
}

export const routes = {
  home: () => '/',
  library: () => '/library',
  set: (setId: string) => `/set/${setId}`,
  glossary: (glossaryId: string) => `/glossary/${glossaryId}`,
  practice: (setId: string, q: PracticeQuery = {}) =>
    withQuery(`/practice/${setId}`, { only: q.only, ids: q.ids?.join(',') }),
  exam: (setId: string) => `/exam/${setId}`,
  review: (setOrGlossaryId?: string) => withQuery('/review', { set: setOrGlossaryId }),
  flashcards: (glossaryId: string, section?: string) => withQuery(`/flashcards/${glossaryId}`, { section }),
  termsQuiz: (glossaryId: string, section?: string) => withQuery(`/terms-quiz/${glossaryId}`, { section }),
  attempt: (attemptId: string) => `/attempt/${attemptId}`,
  customTest: () => '/custom',
  stats: () => '/stats',
  login: () => '/login',
  settings: (q: { recovery?: boolean } = {}) => withQuery('/settings', { recovery: q.recovery ? '1' : undefined }),
}
