import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
// Shell pages (dashboard, library, stats, account) — src/pages/
import { HomePage } from './pages/HomePage'
import { LibraryPage } from './pages/LibraryPage'
import { SetPage } from './pages/SetPage'
import { GlossaryPage } from './pages/GlossaryPage'
import { StatsPage } from './pages/StatsPage'
import { LoginPage } from './pages/LoginPage'
import { SettingsPage } from './pages/SettingsPage'
import { NotFoundPage } from './pages/NotFoundPage'
// Practice engine (all modes) — src/features/quiz/
import { PracticePage } from './features/quiz/PracticePage'
import { ExamPage } from './features/quiz/ExamPage'
import { ReviewPage } from './features/quiz/ReviewPage'
import { FlashcardsPage } from './features/quiz/FlashcardsPage'
import { TermsQuizPage } from './features/quiz/TermsQuizPage'
import { AttemptResultPage } from './features/quiz/AttemptResultPage'
import { CustomTestPage } from './features/quiz/CustomTestPage'

// Routes contract (HashRouter, so links look like #/practice/hp-level-2):
//   /                        dashboard
//   /library                 all subjects, sets, glossaries
//   /set/:setId              set overview: modes + per-question mastery
//   /glossary/:glossaryId    browse terms by section, search
//   /practice/:setId         practice (instant feedback)    ?only=wrong|new  ?ids=q_1,q_2
//   /exam/:setId             timed exam, result at the end
//   /review                  spaced-repetition review       ?set=<setId|glossaryId>
//   /flashcards/:glossaryId  flip cards                      ?section=<name>
//   /terms-quiz/:glossaryId  "guess the term" quiz           ?section=<name>
//   /attempt/:attemptId      result + breakdown of one finished attempt
//   /custom                  "Свій тест" builder (mix sets, count, time, feedback)
//   /stats                   statistics
//   /login                   sign in / sign up
//   /settings                profile, theme, sync, data export/reset
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="set/:setId" element={<SetPage />} />
        <Route path="glossary/:glossaryId" element={<GlossaryPage />} />
        <Route path="practice/:setId" element={<PracticePage />} />
        <Route path="exam/:setId" element={<ExamPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="flashcards/:glossaryId" element={<FlashcardsPage />} />
        <Route path="terms-quiz/:glossaryId" element={<TermsQuizPage />} />
        <Route path="attempt/:attemptId" element={<AttemptResultPage />} />
        <Route path="custom" element={<CustomTestPage />} />
        <Route path="stats" element={<StatsPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
