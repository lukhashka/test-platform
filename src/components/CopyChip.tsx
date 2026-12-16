import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { Icon } from './Icon'
import { toast } from './Toast'
import './rich.css'

/** Copy to the clipboard; falls back to a hidden textarea where the async API is missing (old iOS, http). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the textarea trick
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

/**
 * A long code-like value (bitcoin address, transaction hash) shown in
 * monospace that copies itself on tap, with a «Скопійовано» toast.
 */
export function CopyChip({ text, children }: { text: string; children?: ReactNode }) {
  async function copy(e: MouseEvent | KeyboardEvent) {
    e.preventDefault() // inside <summary> / <a>: copy only
    e.stopPropagation()
    const ok = await copyText(text)
    toast(ok ? 'Скопійовано' : 'Не вдалося скопіювати — виділи текст вручну', ok ? 'ok' : 'bad', 1800)
  }
  // A <span> rather than a <button>: it flows (and wraps) inline with the sentence around it.
  return (
    <span
      role="button"
      tabIndex={0}
      className="rt-copy"
      onClick={copy}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && copy(e)}
      title="Скопіювати"
      aria-label={`Скопіювати ${text}`}
    >
      <code>{children ?? text}</code>
      <Icon name="copy" size={14} />
    </span>
  )
}

/**
 * Bitcoin addresses (bech32 bc1…, legacy 1… / 3…) and 64-hex hashes
 * (transaction ids, block hashes). Global: use with matchAll / split.
 */
export const COPYABLE_RE = /\b(?:bc1[a-z0-9]{20,90}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|[0-9a-f]{64})\b/g

/** Inline code worth a copy button: an address / hash, or any long token without spaces. */
export const isCopyable = (code: string) => new RegExp(`^(?:${COPYABLE_RE.source})$`).test(code) || (code.length >= 24 && !/\s/.test(code))

/**
 * Plain text in which addresses and hashes become tap-to-copy chips.
 * The rest stays ordinary (selectable) text; long tokens wrap anywhere.
 */
export function TextWithCopy({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(COPYABLE_RE)) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    parts.push(<CopyChip key={m.index} text={m[0]} />)
    last = m.index + m[0].length
  }
  if (parts.length === 0) return <>{text}</>
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}
