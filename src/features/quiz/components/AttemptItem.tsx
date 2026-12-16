import type { ReactNode } from 'react'
import type { AnswerLog, GapQuestion, MatchQuestion, MultiQuestion, Question, Term } from '../../../types'
import { decodeGap, decodeMatch, gapSentence, gradeGap, gradeMatch, gradeMulti, rightOptionsOf, type Grade } from '../engine'
import { findItem } from '../lookup'
import { Feedback } from './Feedback'
import { GapQuestionView } from './GapQuestionView'
import { MatchQuestionView } from './MatchQuestionView'
import { MultiQuestionView } from './MultiQuestionView'
import { Explanation, QuestionBadge, QuestionLinks } from './QuestionExtras'
import { StarButton } from './StarButton'
import { TermCard } from './TermQuestionView'
import '../quiz.css'

interface Props {
  log: AnswerLog
  position: number // 1-based within the attempt
}

/** Flashcards log no `picked`; exam logs unanswered items with picked = []. */
const isUnanswered = (log: AnswerLog) => log.picked !== undefined && log.picked.length === 0

function StatusChip({ log, grade }: { log: AnswerLog; grade?: Grade }) {
  if (log.picked === undefined) {
    return <span className={`chip ${log.correct ? 'chip-ok' : 'chip-warn'}`}>{log.correct ? 'Знаю' : 'Ще вчу'}</span>
  }
  if (log.timedOut) return <span className="chip chip-muted">⏱ Час вийшов</span>
  if (isUnanswered(log)) return <span className="chip chip-muted">Без відповіді</span>
  if (log.correct) return <span className="chip chip-ok">✓ Правильно</span>
  if (grade && grade.score > 0) {
    return (
      <span className="chip chip-warn">
        {grade.hits} з {grade.of}
      </span>
    )
  }
  return <span className="chip chip-bad">✕ Помилка</span>
}

/** One reconstructed answer: what was chosen vs what is correct. */
export function AttemptItem({ log, position }: Props) {
  const found = findItem(log.itemId)
  if (!found) {
    return (
      <li className="card qz-break is-missing">
        <span className="qz-break-num">{position}</span>
        <span className="muted">Цього питання вже немає в базі.</span>
      </li>
    )
  }
  if (found.kind === 'term') return <TermItem log={log} position={position} term={found.term} pool={found.glossary.terms} setId={found.glossary.id} />
  const q = found.question
  switch (q.kind) {
    case 'multi':
      return <MultiItem log={log} position={position} question={q} setId={found.set.id} />
    case 'match':
      return <MatchItem log={log} position={position} question={q} setId={found.set.id} />
    case 'gap':
      return <GapItem log={log} position={position} question={q} setId={found.set.id} />
  }
}

interface FrameProps {
  log: AnswerLog
  setId: string // for the ⭐ toggle
  label: string // number shown in the badge
  title: string
  grade?: Grade
  /** For its badge, links and «Чому так» (terms have none). */
  question?: Question
  children: ReactNode
}

/** Small extra notes: retries, re-asked at the end. */
function Extras({ log }: { log: AnswerLog }) {
  return (
    <>
      {log.repeat && <span className="chip chip-muted">Повтор</span>}
      {log.tries && log.tries > 1 ? <span className="chip chip-muted">{log.tries} спроби</span> : null}
    </>
  )
}

function Frame({ log, setId, label, title, grade, question, children }: FrameProps) {
  return (
    <li className={`card qz-break${log.correct ? ' is-ok' : ''}`}>
      <details open={!log.correct}>
        <summary>
          <span className="qz-break-num">{label}</span>
          <span className="qz-break-title">{title}</span>
          <StatusChip log={log} grade={grade} />
          <Extras log={log} />
          <StarButton itemId={log.itemId} setId={setId} compact />
        </summary>
        <div className="qz-break-body">
          {question?.badge && (
            <div>
              <QuestionBadge badge={question.badge} />
            </div>
          )}
          <QuestionLinks links={question?.links} />
          {children}
          <Explanation question={question} />
        </div>
      </details>
    </li>
  )
}

function MultiItem({ log, position, question, setId }: { log: AnswerLog; position: number; question: MultiQuestion; setId: string }) {
  const picked = log.picked ?? []
  const grade = gradeMulti(question, picked)
  return (
    <Frame log={log} setId={setId} label={`№${question.number || position}`} title={question.prompt} grade={grade} question={question}>
      {!isUnanswered(log) && <Feedback grade={grade} kind="multi" />}
      <MultiQuestionView question={question} order={question.choices.map((c) => c.id)} picked={picked} revealed />
    </Frame>
  )
}

function MatchItem({ log, position, question, setId }: { log: AnswerLog; position: number; question: MatchQuestion; setId: string }) {
  const links = decodeMatch(log.picked)
  const grade = gradeMatch(question, links)
  return (
    <Frame log={log} setId={setId} label={`№${question.number || position}`} title={question.prompt} grade={grade} question={question}>
      {!isUnanswered(log) && <Feedback grade={grade} kind="match" />}
      <MatchQuestionView question={question} rightOptions={rightOptionsOf(question)} links={links} revealed />
    </Frame>
  )
}

function GapItem({ log, position, question, setId }: { log: AnswerLog; position: number; question: GapQuestion; setId: string }) {
  const text = decodeGap(log.picked)
  const grade = gradeGap(question, text)
  return (
    <Frame log={log} setId={setId} label={`№${question.number || position}`} title={gapSentence(question)} grade={grade} question={question}>
      {!isUnanswered(log) && <Feedback grade={grade} kind="gap" />}
      <GapQuestionView question={question} text={text} revealed />
    </Frame>
  )
}

function TermItem({
  log,
  position,
  term,
  pool,
  setId,
}: {
  log: AnswerLog
  position: number
  term: Term
  pool: Term[]
  setId: string
}) {
  const chosen = log.picked?.[0]
  const wrongPick = chosen && chosen !== term.id ? pool.find((t) => t.id === chosen) : undefined
  return (
    <Frame log={log} setId={setId} label={String(position)} title={term.term}>
      {wrongPick && (
        <div className="qz-wrong-pick">
          <span className="qz-match-fix-label">Твоя відповідь:</span> {wrongPick.term}
          <p className="muted small">{wrongPick.definition}</p>
        </div>
      )}
      <TermCard term={term} />
    </Frame>
  )
}
