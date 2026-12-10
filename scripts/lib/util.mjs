// Shared helpers: text normalisation, stable ids, colour classification, issues.

import { createHash } from 'node:crypto'

export { cleanText } from './docx.mjs'

/** Apostrophe look-alikes used in Ukrainian text. */
export const APOSTROPHES = "'’ʼ‘`´"
const APOS_RE = /['’ʼ‘`´]/g

/**
 * Key used for hashing / duplicate detection: case-, whitespace-,
 * apostrophe- and quote-insensitive. Never shown to users.
 */
export function normalizeKey(s) {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(APOS_RE, "'")
    .replace(/[“”„«»"]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sha1hex(s) {
  return createHash('sha1').update(s, 'utf8').digest('hex')
}

/** "<prefix>" + first 10 hex chars of sha1(parts joined by \n, normalised). */
export function stableId(prefix, parts) {
  return prefix + sha1hex(parts.map(normalizeKey).join('\n')).slice(0, 10)
}

/**
 * Assign ids, suffixing duplicates ("_2", "_3", ...) and reporting them.
 * @param {{id: string}[]} items
 * @param {(msg: string, item: any) => void} onDuplicate
 */
export function dedupeIds(items, onDuplicate) {
  const seen = new Map()
  for (const it of items) {
    const base = it.id
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    if (n > 1) {
      it.id = `${base}_${n}`
      onDuplicate(`duplicate id ${base} (same content as an earlier item) → renamed to ${it.id}`, it)
    }
  }
}

// ───────────────────────── colours ─────────────────────────

/** hex "RRGGBB" → { h: 0..360, s: 0..1, l: 0..1 } */
export function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h *= 60
  if (h < 0) h += 360
  return { h, s, l }
}

/**
 * Classify a Word run colour by hue: 'green' (correct), 'red' (wrong) or null
 * (black/grey/blue/anything else). Works for 92D050, 00B050, 00FF00, 70AD47,
 * FF0000, C00000, E50000, ... without a fixed list.
 */
export function classifyColor(hex) {
  const hsl = hexToHsl(hex)
  if (!hsl) return null
  const { h, s, l } = hsl
  if (s < 0.3 || l < 0.12 || l > 0.9) return null // greys, near-black, near-white
  if (h >= 70 && h <= 170) return 'green'
  if (h >= 340 || h <= 15) return 'red'
  return null
}

// ───────────────────────── issues ─────────────────────────

/**
 * Collects problems found while parsing.
 *   error   – content would be wrong or lost; the import fails (exit 1, nothing written)
 *   warning – suspicious, needs a human look, but the output is usable
 *   note    – harmless normalisation the parser applied (shown in the report)
 */
export class Issues {
  constructor() {
    this.list = []
  }
  add(level, where, message) {
    this.list.push({ level, where, message })
  }
  error(where, message) {
    this.add('error', where, message)
  }
  warn(where, message) {
    this.add('warning', where, message)
  }
  note(where, message) {
    this.add('note', where, message)
  }
  get errors() {
    return this.list.filter((i) => i.level === 'error')
  }
  get warnings() {
    return this.list.filter((i) => i.level === 'warning')
  }
  get notes() {
    return this.list.filter((i) => i.level === 'note')
  }
}

/** Short preview of a long string for messages. */
export function preview(s, n = 70) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}
