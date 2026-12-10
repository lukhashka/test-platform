import { Icon, type IconName } from './Icon'

export type AlertTone = 'bad' | 'ok' | 'info'

const ICON: Record<AlertTone, IconName> = { bad: 'alert', ok: 'check', info: 'sparkles' }

/** Inline message under a form: errors are announced assertively, the rest politely. */
export function Alert({ text, tone }: { text: string; tone: AlertTone }) {
  return (
    <div className={`pg-alert pg-alert-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon name={ICON[tone]} size={18} />
      <span>{text}</span>
    </div>
  )
}
