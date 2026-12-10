import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import '../quiz.css'

interface Props {
  front: ReactNode
  back: ReactNode
  flipped: boolean
  onFlip: () => void
  /** right = "Знаю", left = "Ще вчу" */
  onSwipe: (direction: 'left' | 'right') => void
}

const SWIPE_PX = 90
const TAP_SLOP_PX = 8

/** Flip card: tap to turn over, drag sideways to answer (touch + mouse). */
export function SwipeCard({ front, back, flipped, onFlip, onSwipe }: Props) {
  const [dx, setDx] = useState(0)
  const start = useRef<number | null>(null)
  const dragged = useRef(false)

  function down(e: PointerEvent<HTMLDivElement>) {
    start.current = e.clientX
    dragged.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    if (start.current === null) return
    const d = e.clientX - start.current
    if (Math.abs(d) > TAP_SLOP_PX) dragged.current = true
    if (dragged.current) setDx(d)
  }

  function up() {
    if (start.current === null) return
    start.current = null
    if (Math.abs(dx) >= SWIPE_PX) onSwipe(dx > 0 ? 'right' : 'left')
    else if (!dragged.current) onFlip()
    setDx(0)
  }

  function cancel() {
    start.current = null
    setDx(0)
  }

  const pull = Math.min(1, Math.abs(dx) / SWIPE_PX)
  return (
    <div
      className={`qz-flash${dx !== 0 ? ' is-dragging' : ''}`}
      style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 30}deg)` : undefined }}
      role="button"
      tabIndex={0}
      aria-label={flipped ? 'Картка (зворот). Торкнись, щоб перевернути' : 'Картка. Торкнись, щоб перевернути'}
      data-qz-option
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
    >
      <div className={`qz-flash-inner${flipped ? ' is-flipped' : ''}`}>
        <div className="qz-flash-face" aria-hidden={flipped}>
          {front}
        </div>
        <div className="qz-flash-face qz-flash-back" aria-hidden={!flipped}>
          {back}
        </div>
      </div>
      {dx !== 0 && (
        <span
          className={`qz-flash-stamp ${dx > 0 ? 'is-know' : 'is-learn'}`}
          style={{ opacity: pull }}
          aria-hidden="true"
        >
          {dx > 0 ? 'Знаю' : 'Ще вчу'}
        </span>
      )}
    </div>
  )
}
