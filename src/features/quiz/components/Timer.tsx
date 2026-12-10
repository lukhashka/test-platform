import { useEffect, useRef } from 'react'
import { useNow } from '../hooks'
import { clock } from '../format'
import '../quiz.css'

interface Props {
  endsAt: number // epoch ms
  onExpire: () => void
  /** Hidden countdown (still enforced): shows up only for the last minute. */
  hidden?: boolean
  /** Short label before the time, e.g. "питання". */
  label?: string
  /** "Urgent" (warm, pulsing) threshold in seconds. Default 60. */
  urgentSec?: number
}

/** Countdown; turns warm near the end and calls onExpire once at 0:00. */
export function Timer({ endsAt, onExpire, hidden = false, label, urgentSec = 60 }: Props) {
  const now = useNow(250)
  const left = (endsAt - now) / 1000
  const fired = useRef(false)
  const expire = useRef(onExpire)
  useEffect(() => {
    expire.current = onExpire
  })
  useEffect(() => {
    if (left <= 0 && !fired.current) {
      fired.current = true
      expire.current()
    }
  }, [left])
  const urgent = left <= urgentSec
  if (hidden && left > urgentSec) return null
  return (
    <span
      className={`qz-timer${urgent ? ' is-urgent' : ''}`}
      role="timer"
      aria-label={`${label ? `${label}: ` : ''}залишилось ${clock(left)}`}
    >
      <span aria-hidden="true">{label ? '⏳' : '⏱'}</span> {clock(left)}
    </span>
  )
}
