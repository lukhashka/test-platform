// Minimal, dependency-free reader for WordprocessingML (word/document.xml).
//
// parseDocument(xml) turns document.xml into a flat list of body blocks:
//   { type: 'p',   index, text, runs, numbered, numId, ilvl, style, styleName }
//   { type: 'tbl', index, rows: [ { cells: [ { paragraphs: Paragraph[], text } ] } ] }
// where every run is { text, bold, italic, underline, color, charStyle, border, fill }
// with formatting already resolved (w:val="0"/"false"/"none" turn a property off).
// style is the paragraph's styleId (differs between files, e.g. "a0"); styleName
// and charStyle are the human style names from styles.xml (w:name), which are stable.
// border / fill are the run's effective w:bdr val and w:shd fill (direct formatting
// over its character style), used by the styled template to find gap runs.
//
// Only what the importers need is modelled. Everything here is pure: it takes
// strings and returns plain objects, so it is easy to unit-test.

import { unzipSync, strFromU8 } from 'fflate'

/** Read word/document.xml (and styles.xml if present) out of a .docx buffer. */
export function readDocx(buffer) {
  const files = unzipSync(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer))
  const doc = files['word/document.xml']
  if (!doc) throw new Error('not a .docx: word/document.xml is missing')
  return {
    documentXml: strFromU8(doc),
    stylesXml: files['word/styles.xml'] ? strFromU8(files['word/styles.xml']) : null,
  }
}

// ───────────────────────── XML → tree ─────────────────────────

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    return ENTITIES[e] ?? m
  })
}

function parseAttrs(src) {
  const attrs = {}
  const re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g
  let m
  while ((m = re.exec(src))) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? '')
  return attrs
}

/** Tiny non-validating XML parser → { name, attrs, children } (text nodes are strings). */
export function parseXml(xml) {
  const root = { name: '#root', attrs: {}, children: [] }
  const stack = [root]
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g
  let m
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1]
    if (m[1] !== undefined) top.children.push(m[1])
    else if (m[6] !== undefined) top.children.push(decodeEntities(m[6]))
    else if (m[3]) {
      if (m[2] === '/') {
        // close: pop to the matching element (tolerates sloppy nesting)
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].name === m[3]) {
            stack.length = i
            break
          }
        }
      } else {
        const el = { name: m[3], attrs: parseAttrs(m[4]), children: [] }
        top.children.push(el)
        if (!m[5]) stack.push(el)
      }
    }
  }
  return root
}

const child = (el, name) => el.children.find((c) => typeof c !== 'string' && c.name === name)
const children = (el, name) => el.children.filter((c) => typeof c !== 'string' && c.name === name)
const textOf = (el) => el.children.filter((c) => typeof c === 'string').join('')

// ───────────────────────── formatting ─────────────────────────

/** On/off property: present → on unless w:val is 0/false/off. */
function toggle(rPr, name) {
  const el = rPr && child(rPr, name)
  if (!el) return undefined
  const v = el.attrs['w:val']
  return !(v === '0' || v === 'false' || v === 'off')
}

function underline(rPr) {
  const el = rPr && child(rPr, 'w:u')
  if (!el) return undefined
  const v = el.attrs['w:val']
  return !(v === 'none' || v === '0' || v === 'false')
}

function color(rPr) {
  const el = rPr && child(rPr, 'w:color')
  if (!el) return undefined
  const v = (el.attrs['w:val'] || '').toUpperCase()
  return v && v !== 'AUTO' ? v : null
}

/** Run box: w:bdr val ("single", "none", …) and w:shd fill ("FFFFCC", "AUTO"); undefined = not set. */
function readBox(rPr) {
  const bdr = rPr && child(rPr, 'w:bdr')
  const shd = rPr && child(rPr, 'w:shd')
  return {
    border: bdr ? bdr.attrs['w:val'] || undefined : undefined,
    fill: shd ? (shd.attrs['w:fill'] || '').toUpperCase() || undefined : undefined,
  }
}

function readRPr(rPr) {
  return {
    bold: toggle(rPr, 'w:b'),
    italic: toggle(rPr, 'w:i'),
    underline: underline(rPr),
    color: color(rPr),
  }
}

/** Merge formatting: later layers override earlier ones where defined. */
function mergeFmt(...layers) {
  const out = { bold: false, italic: false, underline: false, color: null }
  for (const l of layers) {
    if (!l) continue
    for (const k of Object.keys(out)) if (l[k] !== undefined) out[k] = l[k]
  }
  return out
}

/**
 * styles.xml → { para: Map(styleId → fmt), char: Map(styleId → fmt),
 * names: Map(styleId → w:name), charBox: Map(styleId → { border, fill }) } with
 * basedOn chains resolved. Optional: documents without custom styles work fine.
 */
export function parseStyles(stylesXml) {
  const para = new Map()
  const char = new Map()
  const names = new Map()
  const charBox = new Map()
  if (!stylesXml) return { para, char, names, charBox }
  const root = parseXml(stylesXml)
  const stylesEl = child(root, 'w:styles')
  if (!stylesEl) return { para, char, names, charBox }
  const raw = new Map()
  for (const s of children(stylesEl, 'w:style')) {
    const id = s.attrs['w:styleId']
    const basedOn = child(s, 'w:basedOn')?.attrs['w:val']
    const rPr = child(s, 'w:rPr')
    raw.set(id, { type: s.attrs['w:type'], basedOn, fmt: readRPr(rPr), box: readBox(rPr) })
    const name = child(s, 'w:name')?.attrs['w:val']
    if (name) names.set(id, name)
  }
  const resolve = (id, key, seen = new Set()) => {
    const s = raw.get(id)
    if (!s || seen.has(id)) return {}
    seen.add(id)
    const base = s.basedOn ? resolve(s.basedOn, key, seen) : {}
    const out = { ...base }
    for (const [k, v] of Object.entries(s[key])) if (v !== undefined) out[k] = v
    return out
  }
  for (const [id, s] of raw) {
    if (s.type === 'paragraph') para.set(id, resolve(id, 'fmt'))
    else if (s.type === 'character') {
      char.set(id, resolve(id, 'fmt'))
      charBox.set(id, resolve(id, 'box'))
    }
  }
  return { para, char, names, charBox }
}

// ───────────────────────── runs & paragraphs ─────────────────────────

/** Text a run contributes, in order. */
function runText(r) {
  let s = ''
  for (const c of r.children) {
    if (typeof c === 'string') continue
    switch (c.name) {
      case 'w:t':
        s += textOf(c)
        break
      case 'w:tab':
      case 'w:ptab':
        s += '\t'
        break
      case 'w:br':
      case 'w:cr':
        s += '\n'
        break
      case 'w:noBreakHyphen':
        s += '-'
        break
      case 'w:sym': {
        // Symbol-font glyphs: map the usual bullet/dash code points.
        const ch = (c.attrs['w:char'] || '').toUpperCase()
        const map = { F0B7: '•', F0A7: '▪', F0D8: '➢', F0FC: '✓', F02D: '-', F0BE: '—', F06F: 'o' }
        s += map[ch] ?? ''
        break
      }
      default:
        break
    }
  }
  return s
}

/**
 * Collect runs of a paragraph in document order, descending into wrappers
 * (hyperlinks, insertions, smart tags, content controls) but not into
 * deletions, nested paragraphs (text boxes) or field instructions.
 */
function collectRuns(el, out) {
  for (const c of el.children) {
    if (typeof c === 'string') continue
    if (c.name === 'w:r') out.push(c)
    else if (c.name === 'w:del' || c.name === 'w:moveFrom' || c.name === 'w:pPr' || c.name === 'w:p') continue
    else if (c.name === 'mc:AlternateContent') continue // drawings / text boxes
    else collectRuns(c, out)
  }
  return out
}

function readParagraph(p, styles, index) {
  const pPr = child(p, 'w:pPr')
  const style = pPr && child(pPr, 'w:pStyle')?.attrs['w:val']
  const numPr = pPr && child(pPr, 'w:numPr')
  const numId = numPr && child(numPr, 'w:numId')?.attrs['w:val']
  const ilvl = numPr && child(numPr, 'w:ilvl')?.attrs['w:val']
  const paraFmt = style ? styles.para.get(style) : undefined
  const runs = []
  for (const r of collectRuns(p, [])) {
    const text = runText(r)
    if (!text) continue
    const rPr = child(r, 'w:rPr')
    const rStyle = rPr && child(rPr, 'w:rStyle')?.attrs['w:val']
    const fmt = mergeFmt(paraFmt, rStyle ? styles.char.get(rStyle) : undefined, readRPr(rPr))
    const styleBox = (rStyle && styles.charBox.get(rStyle)) || {}
    const box = readBox(rPr)
    runs.push({
      text,
      ...fmt,
      charStyle: (rStyle && styles.names.get(rStyle)) ?? null,
      border: box.border ?? styleBox.border ?? null,
      fill: box.fill ?? styleBox.fill ?? null,
    })
  }
  return {
    type: 'p',
    index,
    style: style ?? null,
    styleName: (style && styles.names.get(style)) ?? null,
    // numId "0" means "numbering removed"
    numbered: Boolean(numId && numId !== '0'),
    numId: numId ?? null,
    ilvl: ilvl !== undefined ? Number(ilvl) : null,
    runs,
    text: runs.map((r) => r.text).join(''),
  }
}

function readTable(tbl, styles, index) {
  const rows = []
  for (const tr of children(tbl, 'w:tr')) {
    const cells = []
    for (const tc of trCells(tr)) {
      const paragraphs = []
      for (const b of flattenBlocks(tc)) {
        if (b.name === 'w:p') paragraphs.push(readParagraph(b, styles, -1))
        else if (b.name === 'w:tbl') {
          // nested table: flatten its paragraphs into the cell
          for (const p of descendants(b, 'w:p')) paragraphs.push(readParagraph(p, styles, -1))
        }
      }
      cells.push({
        paragraphs,
        text: paragraphs
          .map((p) => p.text)
          .join('\n'),
      })
    }
    rows.push({ cells })
  }
  return { type: 'tbl', index, rows }
}

/** w:tc children of a row, looking through w:sdt / w:customXml wrappers. */
function trCells(tr) {
  const out = []
  for (const c of tr.children) {
    if (typeof c === 'string') continue
    if (c.name === 'w:tc') out.push(c)
    else if (c.name === 'w:sdt' || c.name === 'w:customXml') {
      const content = child(c, 'w:sdtContent') ?? c
      out.push(...trCells(content))
    }
  }
  return out
}

function descendants(el, name, out = []) {
  for (const c of el.children) {
    if (typeof c === 'string') continue
    if (c.name === name) out.push(c)
    else descendants(c, name, out)
  }
  return out
}

/** Block-level children (w:p / w:tbl), looking through content controls. */
function flattenBlocks(container) {
  const out = []
  for (const c of container.children) {
    if (typeof c === 'string') continue
    if (c.name === 'w:p' || c.name === 'w:tbl') out.push(c)
    else if (c.name === 'w:sdt') out.push(...flattenBlocks(child(c, 'w:sdtContent') ?? c))
    else if (c.name === 'w:customXml') out.push(...flattenBlocks(c))
  }
  return out
}

/**
 * Parse document.xml into body blocks.
 * @param {string} documentXml
 * @param {{ stylesXml?: string|null }} [opts]
 */
export function parseDocument(documentXml, opts = {}) {
  const styles = parseStyles(opts.stylesXml ?? null)
  const root = parseXml(documentXml)
  const doc = child(root, 'w:document')
  const body = doc && child(doc, 'w:body')
  if (!body) throw new Error('document.xml has no <w:body>')
  const blocks = []
  for (const el of flattenBlocks(body)) {
    const index = blocks.length
    blocks.push(el.name === 'w:p' ? readParagraph(el, styles, index) : readTable(el, styles, index))
  }
  return blocks
}

// ───────────────────────── text helpers ─────────────────────────

/** Collapse whitespace (incl. NBSP, tabs, line breaks) and trim. */
export function cleanText(s) {
  return s
    .replace(/[   \t\r\n]/g, ' ')
    .replace(/[​­﻿]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
}

/** Merge adjacent runs with identical formatting (Word splits runs mid-word). */
export function mergeRuns(runs) {
  const out = []
  for (const r of runs) {
    const last = out[out.length - 1]
    if (
      last &&
      last.bold === r.bold &&
      last.italic === r.italic &&
      last.underline === r.underline &&
      last.color === r.color
    )
      last.text += r.text
    else out.push({ ...r })
  }
  return out
}
