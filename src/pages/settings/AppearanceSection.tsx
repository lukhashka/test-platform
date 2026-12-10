import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import { store, useSettings } from '../../lib/store'
import { DARK_PALETTE_NAME, PALETTES, normalizeMode, normalizePalette, useResolvedMode } from '../../lib/theme'
import type { LightTheme, Settings } from '../../types'
import './appearance.css'

// Owned by the themes agent: theme mode + day palette picker.
const MODES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: 'Як у системі' },
  { value: 'light', label: 'Світла' },
  { value: 'dark', label: 'Темна' },
]

export function AppearanceSection() {
  const settings = useSettings()
  const mode = normalizeMode(settings.theme)
  const palette = normalizePalette(settings.lightTheme)
  const isDarkNow = useResolvedMode() === 'dark'
  return (
    <section className="card">
      <h2>Вигляд</h2>
      <div className="pg-setting">
        <b>Режим</b>
        <Segmented label="Режим теми" value={mode} options={MODES} onChange={(theme) => store.updateSettings({ theme })} />
        <p className="small muted th-hint">
          {mode === 'system'
            ? `Світла вдень, темна «${DARK_PALETTE_NAME}» — коли телефон у темному режимі.`
            : mode === 'dark'
              ? `Темна тема «${DARK_PALETTE_NAME}» — завжди.`
              : 'Світла тема — завжди.'}
        </p>
      </div>
      <div className="pg-setting">
        <b>Денна палітра</b>
        {isDarkNow && (
          <p className="small th-note">
            Зараз діє темна «{DARK_PALETTE_NAME}». Обрана палітра застосується вдень, у світлому режимі.
          </p>
        )}
        <PalettePicker value={palette} onChange={(lightTheme) => store.updateSettings({ lightTheme })} />
      </div>
    </section>
  )
}

const KEY_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Radio group of palette cards; arrows move and select (WAI-ARIA radio pattern). */
function PalettePicker({ value, onChange }: { value: LightTheme; onChange(value: LightTheme): void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const current = PALETTES.findIndex((p) => p.id === value)

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number
    if (Object.hasOwn(KEY_STEP, e.key)) next = (index + KEY_STEP[e.key] + PALETTES.length) % PALETTES.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = PALETTES.length - 1
    else return
    e.preventDefault()
    onChange(PALETTES[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div className="th-grid" role="radiogroup" aria-label="Денна палітра">
      {PALETTES.map((p, i) => {
        const checked = i === current
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-label={p.name}
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className={checked ? 'th-swatch is-active' : 'th-swatch'}
            onClick={() => onChange(p.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <PalettePreview id={p.id} />
            <span className="th-name">{p.name}</span>
            {checked && (
              <span className="th-check" aria-hidden="true">
                <svg viewBox="0 0 16 16" width="12" height="12">
                  <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** A miniature page in the palette's own colours (data-palette scopes the tokens). */
function PalettePreview({ id }: { id: LightTheme }) {
  return (
    <span className="th-preview" data-palette={id} aria-hidden="true">
      <span className="th-mini-card">
        <span className="th-line" />
        <span className="th-line th-line-short" />
        <span className="th-bar">
          <span />
        </span>
      </span>
      <span className="th-mini-row">
        <span className="th-mini-btn" />
        <span className="th-mini-dot" />
      </span>
    </span>
  )
}
