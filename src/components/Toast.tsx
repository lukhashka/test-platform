import { useSyncExternalStore } from 'react'
import { Icon } from './Icon'

// Minimal global toast queue: call toast('Збережено') from anywhere,
// <ToastHost /> (rendered once in Layout) shows the messages.

export type ToastTone = 'info' | 'ok' | 'bad'

interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function toast(message: string, tone: ToastTone = 'info', ms = 3200) {
  const id = nextId++
  items = [...items.slice(-2), { id, message, tone }]
  emit()
  setTimeout(() => dismiss(id), ms)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

const ICON = { info: 'sparkles', ok: 'check', bad: 'alert' } as const

export function ToastHost() {
  const list = useSyncExternalStore(subscribe, () => items, () => items)
  return (
    <div className="ui-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <button key={t.id} type="button" className={`ui-toast ui-toast-${t.tone}`} onClick={() => dismiss(t.id)}>
          <Icon name={ICON[t.tone]} size={18} />
          <span>{t.message}</span>
        </button>
      ))}
    </div>
  )
}
