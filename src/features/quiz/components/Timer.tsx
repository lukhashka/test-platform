import { useEffect, useRef } from 'react'
import { useNow } from '../hooks'
import { clock } from '../format'
import '../quiz.css'

interface Props {
  endsAt: number // epoch ms
  onExpire: () => void
}

/** Countdown; turns warm under a minute and calls onExpire once at 0:00. */
export function Timer({ endsAt, onExpire }: Props) {
  const now = useNow(1000)
  const left = (endsAt - now) / 1000
  const fired = useRef(false)
  useEffect(() => {
    if (left <= 0 && !fired.current) {
      fired.current = true
      onExpire()
    }
  }, [left, onExpire])
  const urgent = left <= 60
  return (
    <span className={`qz-timer${urgent ? ' is-urgent' : ''}`} role="timer" aria-label={`Залишилось ${clock(left)}`}>
      <span aria-hidden="true">⏱</span> {clock(left)}
    </span>
  )
}
