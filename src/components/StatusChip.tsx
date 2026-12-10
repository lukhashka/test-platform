import type { CardStatus } from '../lib/srs'

const LOOK: Record<CardStatus, { label: string; className: string }> = {
  new: { label: 'нове', className: 'chip chip-muted' },
  learning: { label: 'вчу', className: 'chip chip-warn' },
  mastered: { label: 'вивчено', className: 'chip chip-ok' },
}

export function StatusChip({ status }: { status: CardStatus }) {
  return <span className={LOOK[status].className}>{LOOK[status].label}</span>
}
