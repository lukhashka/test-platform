import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import '../quiz.css'

interface Props {
  open: boolean
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Keys pressed inside the sheet (Escape is handled already). */
  onKey?: (e: KeyboardEvent<HTMLDialogElement>) => void
}

/**
 * Modal sheet on native <dialog> (focus trap, Esc, top layer for free).
 * Slides up from the bottom on phones, centred on wide screens.
 * Key events never leak to page-level shortcuts.
 */
export function BottomSheet({ open, title, onClose, children, footer, onKey }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="qz-sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose() // backdrop
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key !== 'Escape') onKey?.(e)
      }}
    >
      {open && (
        <div className="qz-sheet-inner">
          <div className="qz-sheet-handle" aria-hidden="true" />
          <header className="qz-sheet-head">
            <div className="qz-sheet-title" id={titleId}>
              {title}
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Закрити">
              ✕
            </button>
          </header>
          <div className="qz-sheet-body">{children}</div>
          {footer && <footer className="qz-sheet-foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}
