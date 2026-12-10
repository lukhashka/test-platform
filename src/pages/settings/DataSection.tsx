import { useRef, useState, type ChangeEvent } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Icon } from '../../components/Icon'
import { toast } from '../../components/Toast'
import { count } from '../../components/format'
import { store, useProgress } from '../../lib/store'
import { downloadBackup, parseBackup } from './backup'

export function DataSection() {
  const progress = useProgress()
  const fileRef = useRef<HTMLInputElement>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const answers = progress.attempts.reduce((n, a) => n + a.answers.length, 0)

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseBackup(await file.text())
    if (!result.ok) {
      toast(result.error, 'bad', 5000)
      return
    }
    store.importBackup(result.data)
    const added = count(result.data.attempts.length, 'спробу', 'спроби', 'спроб')
    toast(result.skipped ? `Імпортовано ${added}, пропущено пошкоджених записів: ${result.skipped}` : `Імпортовано ${added} 💜`, 'ok')
  }

  return (
    <section className="card">
      <h2>Дані</h2>
      <div className="pg-setting">
        <b>Резервна копія</b>
        <span className="muted small">
          Збережено {count(answers, 'відповідь', 'відповіді', 'відповідей')} і{' '}
          {count(Object.keys(progress.cards).length, 'картку', 'картки', 'карток')}. Файл можна імпортувати на іншому
          пристрої — дані об’єднаються, нічого не зникне.
        </span>
        <div className="row">
          <button type="button" className="btn" onClick={() => downloadBackup(store.getState())}>
            <Icon name="download" /> Експорт
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" /> Імпорт
          </button>
          <input
            ref={fileRef}
            className="pg-file"
            type="file"
            accept="application/json,.json"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void onImport(e)}
          />
        </div>
      </div>
      <div className="pg-setting">
        <b>Скинути прогрес</b>
        <span className="muted small">Видалить усі відповіді й картки. Налаштування залишаться.</span>
        <div className="row">
          <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
            <Icon name="trash" /> Скинути прогрес
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmReset}
        tone="danger"
        title="Скинути весь прогрес?"
        confirmLabel="Так, скинути"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          store.resetProgress()
          setConfirmReset(false)
          toast('Прогрес скинуто. Починаємо з чистого аркуша 🌱', 'info')
        }}
      >
        Усі відповіді, серія днів і статистика зникнуть з цього пристрою{' '}
        і з акаунта (якщо ти увійшла). Скасувати це не можна — за потреби спершу зроби резервну копію.
      </ConfirmDialog>
    </section>
  )
}
