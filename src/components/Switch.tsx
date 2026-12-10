import { useId } from 'react'

interface SwitchProps {
  label: string
  description?: string
  checked: boolean
  onChange(checked: boolean): void
}

/** A settings row with a label and an on/off switch. */
export function Switch({ label, description, checked, onChange }: SwitchProps) {
  const id = useId()
  return (
    <div className="ui-switch-row">
      <label htmlFor={id} className="ui-switch-text">
        <span>{label}</span>
        {description && <span className="muted small">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className="ui-switch"
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  )
}
