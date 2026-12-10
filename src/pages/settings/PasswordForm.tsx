import { useState, type FormEvent } from 'react'
import { Alert, type AlertTone } from '../../components/Alert'
import { PasswordField } from '../../components/PasswordField'
import { toast } from '../../components/Toast'
import { useAuth } from '../../lib/auth'

/** New password (after a recovery link) or a normal "change password". */
export function PasswordForm({ onDone }: { onDone?(): void }) {
  const { updatePassword } = useAuth()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; tone: AlertTone } | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password !== repeat) {
      setMessage({ text: 'Паролі не збігаються.', tone: 'bad' })
      return
    }
    setBusy(true)
    setMessage(null)
    const err = await updatePassword(password)
    setBusy(false)
    if (err) {
      setMessage({ text: err, tone: 'bad' })
      return
    }
    setPassword('')
    setRepeat('')
    toast('Пароль змінено', 'ok')
    onDone?.()
  }

  return (
    <form className="stack" onSubmit={onSubmit}>
      <PasswordField label="Новий пароль" value={password} onChange={setPassword} autoComplete="new-password" />
      <PasswordField label="Повтори пароль" value={repeat} onChange={setRepeat} autoComplete="new-password" />
      {message && <Alert {...message} />}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Зберігаємо…' : 'Зберегти пароль'}
      </button>
    </form>
  )
}
