import { useState } from 'react'
import type { TestSet } from '../../../types'
import { useSettings } from '../../../lib/store'
import { plural } from '../format'
import { Segmented } from './Segmented'
import { SetupField } from './Setup'
import '../quiz.css'

interface Props {
  set: TestSet
  onStart: (count: number, minutes: number) => void // count 0 = all
}

const MINUTE_STEP = 5
const MIN_MINUTES = 5
const MAX_MINUTES = 180

/** Exam start screen: how many questions, how long, the rules. */
export function ExamSetup({ set, onStart }: Props) {
  const settings = useSettings()
  const total = set.questions.length
  const countOptions = [
    ...[10, 20].filter((n) => n < total).map((n) => ({ value: n, label: String(n) })),
    { value: 0, label: `Усі (${total})` },
  ]
  const [count, setCount] = useState(() =>
    countOptions.some((o) => o.value === settings.examQuestionCount) ? settings.examQuestionCount : 0,
  )
  const [minutes, setMinutes] = useState(settings.examMinutes)
  const clampMinutes = (m: number) => Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, m))
  const questions = count || total

  return (
    <div className="qz-page">
      <section className="card qz-setup">
        <span className="chip">Іспит</span>
        <h1 className="qz-title">{set.title}</h1>

        <SetupField label="Кількість питань">
          <Segmented label="Кількість питань" options={countOptions} value={count} onChange={setCount} />
        </SetupField>

        <SetupField label="Час">
          <div className="qz-stepper" role="group" aria-label="Тривалість у хвилинах">
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => setMinutes(clampMinutes(minutes - MINUTE_STEP))}
              disabled={minutes <= MIN_MINUTES}
              aria-label="Менше часу"
            >
              −
            </button>
            <output className="qz-stepper-value" aria-live="polite">
              {minutes} хв
            </output>
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => setMinutes(clampMinutes(minutes + MINUTE_STEP))}
              disabled={minutes >= MAX_MINUTES}
              aria-label="Більше часу"
            >
              +
            </button>
          </div>
        </SetupField>

        <ul className="qz-rules">
          <li>
            {questions} {plural(questions, ['питання', 'питання', 'питань'])} за {minutes} хв. Коли час вийде, тест
            здасться сам.
          </li>
          <li>Відповіді не перевіряються до кінця — результат і розбір побачиш після здачі.</li>
          <li>Можна вільно переходити між питаннями й позначати сумнівні ⚑.</li>
          <li>
            Часткові бали: за питання — частка правильно обраних відповідей мінус помилково обрані; за відповідність —
            частка правильних пар. Підсумок — у балах зі 100.
          </li>
        </ul>

        <button type="button" className="btn btn-primary btn-block" onClick={() => onStart(count, minutes)}>
          Почати іспит
        </button>
      </section>
    </div>
  )
}
