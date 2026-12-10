import { useAuth, type SyncStatus } from '../lib/auth'
import { Icon, type IconName } from './Icon'

export const SYNC_INFO: Record<SyncStatus, { icon: IconName; label: string; tone: string }> = {
  disabled: { icon: 'cloudOff', label: 'Лише на цьому пристрої', tone: 'muted' },
  idle: { icon: 'cloudCheck', label: 'Синхронізовано', tone: 'ok' },
  syncing: { icon: 'sync', label: 'Синхронізація…', tone: 'accent' },
  error: { icon: 'alert', label: 'Помилка синхронізації', tone: 'bad' },
  offline: { icon: 'cloudOff', label: 'Офлайн — збережемо пізніше', tone: 'warn' },
}

/** Header cloud icon; only shown for signed-in users. Tap = sync now. */
export function SyncIndicator() {
  const { status, sync, syncNow } = useAuth()
  if (status !== 'signed-in') return null
  const info = SYNC_INFO[sync.status]
  const pending = sync.pending > 0 ? ` · не надіслано: ${sync.pending}` : ''
  return (
    <button
      type="button"
      className={`ui-sync ui-sync-${info.tone}${sync.status === 'syncing' ? ' is-spinning' : ''}`}
      onClick={() => void syncNow()}
      title={sync.error ?? info.label + pending}
      aria-label={`${info.label}${pending}. Синхронізувати зараз`}
    >
      <Icon name={info.icon} size={20} />
      <span className="ui-sync-label">{info.label}</span>
      {sync.pending > 0 && <span className="ui-sync-pending">{sync.pending}</span>}
    </button>
  )
}
