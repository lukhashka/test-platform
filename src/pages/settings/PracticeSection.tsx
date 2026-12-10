import { Segmented } from '../../components/Segmented'
import { Switch } from '../../components/Switch'
import { store, useSettings } from '../../lib/store'
import type { Settings } from '../../types'
import { numberOptions } from './options'

// Owned by the quiz agent: default practice / exam settings.
const update = (patch: Partial<Settings>) => store.updateSettings(patch)

export function PracticeSection() {
  const settings = useSettings()
  return (
    <section className="card">
      <h2>Тренування</h2>
      <div className="pg-setting">
        <Switch
          label="Перемішувати питання"
          checked={settings.shuffleQuestions}
          onChange={(shuffleQuestions) => update({ shuffleQuestions })}
        />
        <Switch
          label="Перемішувати варіанти відповідей"
          checked={settings.shuffleChoices}
          onChange={(shuffleChoices) => update({ shuffleChoices })}
        />
        <Switch
          label="Підказка «обери N»"
          description="Показувати, скільки відповідей правильні"
          checked={settings.showHintCount}
          onChange={(showHintCount) => update({ showHintCount })}
        />
      </div>
      <div className="pg-setting">
        <b>Іспит: тривалість</b>
        <Segmented
          label="Тривалість іспиту"
          value={settings.examMinutes}
          options={numberOptions([10, 15, 20, 30, 45, 60], settings.examMinutes, (n) => `${n} хв`)}
          onChange={(examMinutes) => update({ examMinutes })}
        />
      </div>
      <div className="pg-setting">
        <b>Іспит: кількість питань</b>
        <Segmented
          label="Кількість питань в іспиті"
          value={settings.examQuestionCount}
          options={numberOptions([0, 10, 15, 20, 25, 30], settings.examQuestionCount, (n) => (n ? String(n) : 'Усі'))}
          onChange={(examQuestionCount) => update({ examQuestionCount })}
        />
      </div>
    </section>
  )
}
