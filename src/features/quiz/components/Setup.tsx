import type { ReactNode } from 'react'
import type { Glossary } from '../../../types'
import '../quiz.css'

/** Labelled row of a start screen (not a <label>: it may hold several buttons). */
export function SetupField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="qz-field">
      <div className="qz-field-label">{label}</div>
      {children}
    </div>
  )
}

interface SectionSelectProps {
  glossary: Glossary
  value: string | null
  onChange: (section: string | null) => void
}

export function SectionSelect({ glossary, value, onChange }: SectionSelectProps) {
  if (glossary.sections.length < 2) return null
  const countOf = (s: string) => glossary.terms.filter((t) => t.section === s).length
  return (
    <SetupField label="Розділ">
      <select
        className="input"
        value={value && glossary.sections.includes(value) ? value : ''}
        onChange={(e) => onChange(e.target.value || null)}
        aria-label="Розділ"
      >
        <option value="">Усі розділи ({glossary.terms.length})</option>
        {glossary.sections.map((s) => (
          <option key={s} value={s}>
            {s} ({countOf(s)})
          </option>
        ))}
      </select>
    </SetupField>
  )
}
