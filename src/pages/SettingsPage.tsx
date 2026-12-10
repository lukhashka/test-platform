import { useState, type FormEvent } from 'react'
import { Segmented } from '../components/Segmented'
import { Switch } from '../components/Switch'
import { toast } from '../components/Toast'
import { useAuth } from '../lib/auth'
import { store, useSettings } from '../lib/store'
import type { Settings } from '../types'
import { AccountSection, RecoveryCard } from './settings/AccountSection'
import { DataSection } from './settings/DataSection'

type Option<T> = { value: T; label: string }

/** Fixed choices plus the current value, if it came from elsewhere (import, older version). */
function numberOptions(values: number[], current: number, label: (n: number) => string): Option<number>[] {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b)
  return all.map((value) => ({ value, label: label(value) }))
}

const THEMES: Option<Settings['theme']>[] = [
  { value: 'system', label: 'Системна' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
]

const update = (patch: Partial<Settings>) => store.updateSettings(patch)

export function SettingsPage() {
  const { recovery } = useAuth()
  const settings = useSettings()

  return (
    <div className="pg">
      <header className="pg-head">
        <h1>Профіль</h1>
        <p>Акаунт, вигляд і налаштування тренування.</p>
      </header>

      {recovery && <RecoveryCard />}
      <AccountSection />

      <section className="card">
        <h2>Про тебе</h2>
        <NameSetting key={settings.displayName} current={settings.displayName} />
        <div className="pg-setting">
          <b>Тема</b>
          <Segmented label="Тема" value={settings.theme} options={THEMES} onChange={(theme) => update({ theme })} />
        </div>
        <div className="pg-setting">
          <b>Ціль на день</b>
          <span className="muted small">Скільки відповідей на день вважати виконаною ціллю.</span>
          <Segmented
            label="Ціль на день"
            value={settings.dailyGoal}
            options={numberOptions([10, 20, 30, 50, 75, 100], settings.dailyGoal, String)}
            onChange={(dailyGoal) => update({ dailyGoal })}
          />
        </div>
      </section>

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

      <DataSection />

      <footer className="pg-about">
        <p>Тренажер тестів · зроблено з любов’ю 💜</p>
        <p>Працює й без інтернету: прогрес зберігається на пристрої.</p>
      </footer>
    </div>
  )
}

function NameSetting({ current }: { current: string }) {
  const [name, setName] = useState(current)
  const dirty = name.trim() !== current

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update({ displayName: name.trim() })
    toast('Ім’я збережено', 'ok')
  }

  return (
    <form className="pg-setting" onSubmit={onSubmit}>
      <label htmlFor="display-name">
        <b>Ім’я</b>
      </label>
      <span className="muted small">Так тебе вітатиме головна сторінка.</span>
      <div className="row">
        <input
          id="display-name"
          className="input pg-grow"
          autoComplete="given-name"
          maxLength={40}
          value={name}
          placeholder="Як до тебе звертатися?"
          onChange={(e) => setName(e.target.value)}
        />
        {dirty && (
          <button type="submit" className="btn btn-primary">
            Зберегти
          </button>
        )}
      </div>
    </form>
  )
}
