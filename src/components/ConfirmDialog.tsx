import { useEffect, useId, useRef, type ReactNode } from 'react'

interface ConfirmDialogProps {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** 'danger' paints the confirm button red. */
  tone?: 'primary' | 'danger'
  onConfirm(): void
  onCancel(): void
}

/**
 * Accessible modal built on <dialog>: focus trap, Esc and backdrop close.
 * showModal() focuses the first button, which is the safe "cancel".
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = 'Підтвердити',
  cancelLabel = 'Скасувати',
  tone = 'primary',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const textId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      aria-labelledby={titleId}
      aria-describedby={children ? textId : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      {open && (
        <div className="ui-dialog-body">
          <h2 id={titleId}>{title}</h2>
          {children && (
            <div id={textId} className="muted">
              {children}
            </div>
          )}
          <div className="ui-dialog-actions">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              {cancelLabel}
            </button>
            <button
              type="button"
              className={tone === 'danger' ? 'btn ui-btn-danger-solid' : 'btn btn-primary'}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}
