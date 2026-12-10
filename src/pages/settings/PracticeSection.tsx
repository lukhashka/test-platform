import { Segmented } from '../../components/Segmented'
import { Switch } from '../../components/Switch'
import { store, useSettings } from '../../lib/store'
import type { Settings } from '../../types'
import {
  AUTO_ADVANCE_MS,
  MINUTE_OPTIONS,
  PASS_OPTIONS,
  QUESTION_SECONDS,
  RETRY_OPTIONS,
} from '../../features/quiz/session'
import { numberOptions } from './options'

// Owned by the quiz agent: default practice / exam settings.
// Every session can still change them on its start sheet.
const update = (patch: Partial<Settings>) => store.updateSettings(patch)

const minutes = (n: number) => (n ? `${n} хв` : 'Вимк.')

export function PracticeSection() {
  const s = useSettings()
  return (
    <section className="card">
      <h2>Тренування</h2>
      <p className="muted small">Типові налаштування. Перед кожним тестом їх можна змінити.</p>
      <div className="pg-setting">
        <Switch
          label="Екран налаштувань перед тренуванням"
          description="Вимкнено — тренування починається одразу з типовими налаштуваннями"
          checked={s.practiceSetupScreen}
          onChange={(practiceSetupScreen) => update({ practiceSetupScreen })}
        />
        <Switch
          label="Перемішувати питання"
          description="Вимкнено — у порядку, як у документі"
          checked={s.shuffleQuestions}
          onChange={(shuffleQuestions) => update({ shuffleQuestions })}
        />
        <Switch
          label="Перемішувати варіанти відповідей"
          checked={s.shuffleChoices}
          onChange={(shuffleChoices) => update({ shuffleChoices })}
        />
        <Switch
          label="Підказка «обери N»"
          description="Показувати, скільки відповідей правильні"
          checked={s.showHintCount}
          onChange={(showHintCount) => update({ showHintCount })}
        />
        <Switch
          label="Часткові бали"
          description="Вимкнено — бал лише за повністю правильну відповідь"
          checked={s.partialCredit}
          onChange={(partialCredit) => update({ partialCredit })}
        />
      </div>
      <div className="pg-setting">
        <b>Правильні відповіді</b>
        <Segmented
          label="Коли показувати правильні відповіді"
          value={s.feedbackMode}
          options={[
            { value: 'instant', label: 'Після кожної відповіді' },
            { value: 'end', label: 'Лише в кінці' },
          ]}
          onChange={(feedbackMode) => update({ feedbackMode })}
        />
      </div>
      <div className="pg-setting">
        <b>Після помилки</b>
        <Segmented
          label="Після помилки"
          value={s.wrongAnswerMode}
          options={[
            { value: 'reveal', label: 'Показати правильну' },
            { value: 'retry', label: 'Ще спроба' },
            { value: 'on-demand', label: 'На вимогу' },
          ]}
          onChange={(wrongAnswerMode) => update({ wrongAnswerMode })}
        />
        {s.wrongAnswerMode === 'retry' && (
          <Segmented
            label="Спроб на питання"
            value={s.retryLimit}
            options={numberOptions(RETRY_OPTIONS, s.retryLimit, (n) => `${n} спроби`)}
            onChange={(retryLimit) => update({ retryLimit })}
          />
        )}
      </div>
      <div className="pg-setting">
        <b>Тренування: кількість питань</b>
        <Segmented
          label="Кількість питань у тренуванні"
          value={s.practiceQuestionCount}
          options={numberOptions([0, 10, 20, 30], s.practiceQuestionCount, (n) => (n ? String(n) : 'Усі'))}
          onChange={(practiceQuestionCount) => update({ practiceQuestionCount })}
        />
      </div>
      <div className="pg-setting">
        <b>Тренування: обмеження часу</b>
        <Segmented
          label="Обмеження часу на тренування"
          value={s.practiceMinutes}
          options={numberOptions(MINUTE_OPTIONS, s.practiceMinutes, minutes)}
          onChange={(practiceMinutes) => update({ practiceMinutes })}
        />
      </div>
      <div className="pg-setting">
        <b>Час на одне питання</b>
        <Segmented
          label="Час на одне питання"
          value={s.questionSeconds}
          options={numberOptions(QUESTION_SECONDS, s.questionSeconds, (n) => (n ? `${n} с` : 'Вимк.'))}
          onChange={(questionSeconds) => update({ questionSeconds })}
        />
        <Switch
          label="Показувати таймер"
          description="Вимкнено — з’являється лише наприкінці"
          checked={s.showTimer}
          onChange={(showTimer) => update({ showTimer })}
        />
      </div>
      <div className="pg-setting">
        <b>Далі після правильної відповіді</b>
        <Segmented
          label="Автоперехід після правильної відповіді"
          value={s.autoAdvanceMs}
          options={numberOptions(AUTO_ADVANCE_MS, s.autoAdvanceMs, (ms) => (ms ? `За ${ms / 1000} с` : 'Кнопкою'))}
          onChange={(autoAdvanceMs) => update({ autoAdvanceMs })}
        />
        <Switch
          label="Повторювати помилки в кінці"
          description="Неправильні питання — ще раз, один раз"
          checked={s.repeatMistakes}
          onChange={(repeatMistakes) => update({ repeatMistakes })}
        />
        <Switch
          label="Вібрація"
          description="Відгук на телефоні (на iPhone недоступно)"
          checked={s.vibration}
          onChange={(vibration) => update({ vibration })}
        />
      </div>

      <h2>Іспит</h2>
      <div className="pg-setting">
        <b>Тривалість</b>
        <Segmented
          label="Тривалість іспиту"
          value={s.examMinutes}
          options={numberOptions(MINUTE_OPTIONS, s.examMinutes, (n) => (n ? `${n} хв` : 'Без обмеження'))}
          onChange={(examMinutes) => update({ examMinutes })}
        />
      </div>
      <div className="pg-setting">
        <b>Кількість питань</b>
        <Segmented
          label="Кількість питань в іспиті"
          value={s.examQuestionCount}
          options={numberOptions([0, 10, 15, 20, 25, 30], s.examQuestionCount, (n) => (n ? String(n) : 'Усі'))}
          onChange={(examQuestionCount) => update({ examQuestionCount })}
        />
      </div>
      <div className="pg-setting">
        <b>Прохідний бал</b>
        <Segmented
          label="Прохідний бал іспиту"
          value={s.examPassPercent}
          options={numberOptions(PASS_OPTIONS, s.examPassPercent, (n) => (n ? `${n}` : 'Без порогу'))}
          onChange={(examPassPercent) => update({ examPassPercent })}
        />
        <Switch
          label="Можна повертатися до питань"
          checked={s.examAllowBack}
          onChange={(examAllowBack) => update({ examAllowBack })}
        />
        <Switch
          label="Завжди питати перед здачею"
          description="Інакше — лише коли є питання без відповіді"
          checked={s.examConfirmSubmit}
          onChange={(examConfirmSubmit) => update({ examConfirmSubmit })}
        />
      </div>
    </section>
  )
}
