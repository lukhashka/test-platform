import type { ReactNode } from 'react'
import type { SourceFilter } from '../engine'
import { plural } from '../format'
import type { SessionConfig } from '../session'
import { SessionSetup } from './SessionSetup'
import '../quiz.css'

interface Props {
  title: string
  config: SessionConfig
  onChange: (config: SessionConfig) => void
  available: number
  sourceCounts?: Partial<Record<SourceFilter, number>>
  hasNumbers: boolean
  onStart: () => void
  top?: ReactNode
  blocked?: string
  chip?: string
}

/** Exam start screen: the shared start sheet plus the exam rules. */
export function ExamSetup({ title, config: c, available, chip = 'Іспит', ...rest }: Props) {
  const questions = c.count > 0 && c.count < available ? c.count : available
  const oneWay = !c.allowBack || c.questionSec > 0
  const rules = (
    <ul className="qz-rules">
      <li>
        {questions} {plural(questions, ['питання', 'питання', 'питань'])}
        {c.minutes > 0 ? ` за ${c.minutes} хв. Коли час вийде, тест здасться сам.` : ' без обмеження часу.'}
        {c.questionSec > 0 && ` На кожне питання — ${c.questionSec} с.`}
      </li>
      <li>Відповіді не перевіряються до кінця — результат і розбір побачиш після здачі.</li>
      <li>
        {oneWay
          ? 'Лише вперед: повернутися до попереднього питання не можна.'
          : 'Можна вільно переходити між питаннями й позначати сумнівні ⚑.'}
      </li>
      <li>
        {c.partialCredit
          ? 'Часткові бали: за питання — частка правильно обраних відповідей мінус помилково обрані; за відповідність — частка правильних пар.'
          : 'Без часткових балів: бал лише за повністю правильну відповідь.'}{' '}
        Підсумок — у балах зі 100{c.passPercent > 0 ? `, прохідний — ${c.passPercent}` : ''}.
      </li>
    </ul>
  )
  return (
    <SessionSetup
      kind="exam"
      chip={chip}
      title={title}
      config={c}
      available={available}
      rules={rules}
      startLabel="Почати іспит"
      {...rest}
    />
  )
}
