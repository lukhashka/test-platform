import { Segmented } from '../../components/Segmented'
import { store, useSettings } from '../../lib/store'
import type { Settings } from '../../types'

// Owned by the themes agent: theme mode + light palette picker.
const MODES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: 'Системна' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
]

export function AppearanceSection() {
  const settings = useSettings()
  return (
    <section className="card">
      <h2>Вигляд</h2>
      <div className="pg-setting">
        <b>Тема</b>
        <Segmented
          label="Тема"
          value={settings.theme}
          options={MODES}
          onChange={(theme) => store.updateSettings({ theme })}
        />
      </div>
    </section>
  )
}
