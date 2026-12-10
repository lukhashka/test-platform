import { lazy, useEffect, type ComponentType, type ReactNode } from 'react'
import { useRoutes, type RouteObject } from 'react-router-dom'
import { Layout } from './components/Layout'
import { routeTree, type MetaRoute, type RouteId } from './components/routeMeta'
// The dashboard is the usual entry point: keep it in the main bundle.
import { HomePage } from './pages/HomePage'

// Every other page is its own chunk, loaded on first visit (Layout shows a
// skeleton meanwhile) and prefetched once the browser is idle.
const loaders = {
  // Shell pages (library, subject, set, glossary, stats, account) — src/pages/
  library: () => import('./pages/LibraryPage'),
  subject: () => import('./pages/SubjectPage'),
  item: () => import('./pages/ItemPage'),
  stats: () => import('./pages/StatsPage'),
  login: () => import('./pages/LoginPage'),
  settings: () => import('./pages/SettingsPage'),
  notFound: () => import('./pages/NotFoundPage'),
  // Practice engine (all modes) — src/features/quiz/
  practice: () => import('./features/quiz/PracticePage'),
  exam: () => import('./features/quiz/ExamPage'),
  review: () => import('./features/quiz/ReviewPage'),
  flashcards: () => import('./features/quiz/FlashcardsPage'),
  termsQuiz: () => import('./features/quiz/TermsQuizPage'),
  attempt: () => import('./features/quiz/AttemptResultPage'),
  customTest: () => import('./features/quiz/CustomTestPage'),
}

function page<M, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType })))
}

const LibraryPage = page(loaders.library, 'LibraryPage')
const SubjectPage = page(loaders.subject, 'SubjectPage')
const ItemPage = page(loaders.item, 'ItemPage')
const StatsPage = page(loaders.stats, 'StatsPage')
const LoginPage = page(loaders.login, 'LoginPage')
const SettingsPage = page(loaders.settings, 'SettingsPage')
const NotFoundPage = page(loaders.notFound, 'NotFoundPage')
const PracticePage = page(loaders.practice, 'PracticePage')
const ExamPage = page(loaders.exam, 'ExamPage')
const ReviewPage = page(loaders.review, 'ReviewPage')
const FlashcardsPage = page(loaders.flashcards, 'FlashcardsPage')
const TermsQuizPage = page(loaders.termsQuiz, 'TermsQuizPage')
const AttemptResultPage = page(loaders.attempt, 'AttemptResultPage')
const CustomTestPage = page(loaders.customTest, 'CustomTestPage')

// Paths, params and breadcrumbs live in components/routeMeta.ts (the URL words
// in lib/routes.ts, with the full URL table at its top); this file only says
// which page renders each route.
const ELEMENTS: Record<RouteId, ReactNode> = {
  home: <HomePage />,
  library: <LibraryPage />,
  review: <ReviewPage />,
  stats: <StatsPage />,
  settings: <SettingsPage />,
  login: <LoginPage />,
  customTest: <CustomTestPage />,
  attempt: <AttemptResultPage />,
  subject: null, // parent route: renders its children
  subjectPage: <SubjectPage />,
  item: null,
  itemPage: <ItemPage />, // set page or glossary page, by slug
  practice: <PracticePage />,
  exam: <ExamPage />,
  itemReview: <ReviewPage />,
  flashcards: <FlashcardsPage />,
  termsQuiz: <TermsQuizPage />,
  notFound: <NotFoundPage />,
}

function withElements(tree: MetaRoute[]): RouteObject[] {
  return tree.map(
    (r) =>
      ({
        id: r.id,
        path: r.path,
        index: r.index,
        handle: r.handle,
        element: ELEMENTS[r.id] ?? undefined,
        children: r.children && withElements(r.children),
      }) as RouteObject,
  )
}

const ROUTES: RouteObject[] = [{ element: <Layout />, children: withElements(routeTree) }]

/** Load the remaining page chunks in the background once the app has settled. */
function usePrefetchPages() {
  useEffect(() => {
    const run = () => Object.values(loaders).forEach((load) => void load().catch(() => {}))
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(run, { timeout: 5000 })
      return () => window.cancelIdleCallback(id)
    }
    const t = setTimeout(run, 2500)
    return () => clearTimeout(t)
  }, [])
}

export function App() {
  usePrefetchPages()
  return useRoutes(ROUTES)
}
