/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PALETTES, normalizeMode, normalizePalette } from './theme'

// ── Parse theme.css ──────────────────────────────────────────
// Read from disk: vitest stubs `?raw` CSS imports to an empty string.
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const css = read('../styles/theme.css')
const indexHtml = read('../../index.html')

type Tokens = Record<string, string>

/** Innermost rule blocks: selector → declared custom properties. */
function parseBlocks(source: string): { selector: string; tokens: Tokens }[] {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: { selector: string; tokens: Tokens }[] = []
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const tokens: Tokens = {}
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens[d[1]] = d[2].trim()
    out.push({ selector: m[1].replace(/\s+/g, ' ').trim(), tokens })
  }
  return out
}

const blocks = parseBlocks(css)
const blockFor = (pred: (sel: string) => boolean) => {
  const found = blocks.filter((b) => pred(b.selector))
  if (found.length === 0) throw new Error('theme.css block not found')
  return found
}

const shared = blockFor((s) => s === ':root, [data-palette]')[0].tokens
const paletteBlock = (id: string) => blockFor((s) => s.split(',').map((x) => x.trim()).includes(`[data-palette='${id}']`))[0].tokens
const darkBlocks = blockFor((s) => s.startsWith('html:root') && s.includes('data-theme')).map((b) => b.tokens)

const palettes: { name: string; tokens: Tokens; own: Tokens }[] = [
  ...PALETTES.map((p) => ({ name: p.id, own: paletteBlock(p.id), tokens: { ...shared, ...paletteBlock(p.id) } })),
  { name: 'dark', own: darkBlocks[0], tokens: darkBlocks[0] },
]

// ── WCAG contrast ────────────────────────────────────────────

function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// [foreground, background, minimum ratio]
const PAIRS: [string, string, number][] = [
  ['--text', '--bg', 4.5],
  ['--text', '--surface', 4.5],
  ['--text-2', '--surface', 4.5],
  ['--text-2', '--bg', 4.5],
  ['--text', '--mark-bg', 4.5],
  ['--accent-text', '--accent', 4.5],
  ['--accent-text', '--accent-strong', 4.5], // primary button hover
  ['--accent-strong', '--surface', 4.5], // links
  ['--accent-strong', '--accent-soft', 4.5], // .btn-soft, .chip
  ['--on-pink-strong', '--pink-strong', 4.5], // badges
  ['--pink-strong', '--pink-soft', 3], // tone tiles
  ['--on-bad', '--bad', 4.5], // solid danger button
  ['--ok', '--ok-soft', 3],
  ['--bad', '--bad-soft', 3],
  ['--warn', '--warn-soft', 3],
]

const COLOUR_TOKENS = Object.keys({ ...shared, ...paletteBlock('lavender') })

describe('theme.css palettes', () => {
  it('has the five day palettes and one dark palette', () => {
    expect(PALETTES.map((p) => p.id)).toEqual(['lavender', 'rose', 'mint', 'peach', 'sky'])
    expect(darkBlocks).toHaveLength(2)
  })

  it('both dark blocks (media query + data-theme) are identical', () => {
    expect(darkBlocks[1]).toEqual(darkBlocks[0])
  })

  it.each(palettes.map((p) => [p.name, p] as const))('%s declares every colour token', (_name, p) => {
    // Dark must redeclare everything, or a day palette would leak through.
    const own = p.name === 'dark' ? p.own : p.tokens
    for (const t of COLOUR_TOKENS) expect(own, t).toHaveProperty(t)
    // Day palettes declare their own palette-specific tokens explicitly.
    if (p.name !== 'dark') for (const t of Object.keys(paletteBlock('lavender'))) expect(p.own, t).toHaveProperty(t)
  })

  it.each(palettes.map((p) => [p.name, p] as const))('%s meets the WCAG contrast minimums', (_name, p) => {
    const failures: string[] = []
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(p.tokens[fg], p.tokens[bg])
      if (ratio < min) failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)} < ${min}`)
    }
    expect(failures).toEqual([])
  })
})

describe('index.html theme-boot block', () => {
  const block = indexHtml.match(/<!-- theme-boot -->([\s\S]*?)<!-- \/theme-boot -->/)?.[1] ?? ''

  it('exists and reads the tp:theme key', () => {
    expect(block).toContain("localStorage.getItem('tp:theme')")
  })

  it('knows the same --bg per palette as theme.css', () => {
    const map = block.match(/var BG = (\{[^}]*\})/)?.[1] ?? '{}'
    const bg = JSON.parse(map.replace(/'/g, '"').replace(/(\w+):/g, '"$1":')) as Record<string, string>
    expect(Object.keys(bg).sort()).toEqual(PALETTES.map((p) => p.id).sort())
    for (const p of PALETTES) expect(bg[p.id], p.id).toBe(paletteBlock(p.id)['--bg'])
    expect(block).toContain(`var DARK_BG = '${darkBlocks[0]['--bg']}'`)
  })
})

describe('settings tolerance', () => {
  it('falls back to lavender / system for missing or unknown values', () => {
    expect(normalizePalette(undefined)).toBe('lavender')
    expect(normalizePalette('neon')).toBe('lavender')
    expect(normalizePalette('toString')).toBe('lavender')
    expect(normalizePalette('mint')).toBe('mint')
    expect(normalizeMode(undefined)).toBe('system')
    expect(normalizeMode('dark')).toBe('dark')
  })
})
