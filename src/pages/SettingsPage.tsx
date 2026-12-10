import { useState, type FormEvent } from 'react'
import { Segmented } from '../components/Segmented'
import { toast } from '../components/Toast'
import { useAuth } from '../lib/auth'
import { store, useSettings } from '../lib/store'
import type { Settings } from '../types'
import { AccountSection, RecoveryCard } from './settings/AccountSection'
import { AppearanceSection } from './settings/AppearanceSection'
import { DataSection } from './settings/DataSection'
import { PracticeSection } from './settings/PracticeSection'

import { numberOptions } from './settings/options'
import { InstallCard } from '../app/InstallCard'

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
      <InstallCard variant="row" />
      <AppearanceSection />

      <section className="card">
        <h2>Про тебе</h2>
        <NameSetting key={settings.displayName} current={settings.displayName} />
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

      <PracticeSection />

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
