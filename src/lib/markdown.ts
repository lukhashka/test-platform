// ─────────────────────────────────────────────────────────────
// A small, safe Markdown parser for guide pages (src/types.ts Guide) and
// short texts (set intros, explanations). It produces a plain tree that
// src/components/Markdown.tsx turns into React elements: raw HTML in the
// source is never interpreted (it stays visible text), and link / image
// URLs are limited to http(s), mailto and in-page / relative paths.
//
// Supported (a GitHub-flavoured subset): # ## ### headings, paragraphs,
// **bold**, *italic*, `code`, ``` fenced code ```, - / 1. lists (nested),
// > blockquotes, | tables |, [links](url), ![images](url), bare https://
// links, --- rules, hard line breaks (two trailing spaces or "\").
// ─────────────────────────────────────────────────────────────

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'image'; src: string; alt: string }
  | { type: 'br' }

export type Align = 'left' | 'center' | 'right' | null

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; id: string; children: Inline[]; text: string }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; children: Block[] }
  | { type: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: 'hr' }

// ───────────────────────── URLs ─────────────────────────

/** The URL if it is safe to put in href/src (http(s), mailto, #anchor, relative path), else null. */
export function safeUrl(raw: string): string | null {
  const url = raw.trim().replace(/^<|>$/g, '')
  if (!url || /[\s<>"]/.test(url)) return null
  if (/^(?:https?:\/\/|mailto:)/i.test(url)) return url
  // eslint-disable-next-line no-control-regex
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || /[\u0000-\u001f]/.test(url)) return null // javascript:, data:, …
  if (url.startsWith('//')) return null // protocol-relative: another host
  return url
}

export const isExternalUrl = (href: string) => /^(?:https?:)?\/\//i.test(href)

// ───────────────────────── inline ─────────────────────────

const ESCAPABLE = '\\`*_{}[]()#+-.!|>~'
const BARE_URL = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"»”]/g

/** Text with bare https:// URLs turned into links. */
function textWithAutolinks(text: string, out: Inline[]) {
  let last = 0
  for (const m of text.matchAll(BARE_URL)) {
    if (m.index > last) pushText(out, text.slice(last, m.index))
    out.push({ type: 'link', href: m[0], children: [{ type: 'text', text: m[0] }] })
    last = m.index + m[0].length
  }
  if (last < text.length) pushText(out, text.slice(last))
}

function pushText(out: Inline[], text: string) {
  const prev = out[out.length - 1]
  if (prev?.type === 'text') prev.text += text
  else out.push({ type: 'text', text })
}

/** Index of the `]` closing the `[` at `open`, honouring nesting and escapes; -1 if none. */
function closingBracket(s: string, open: number): number {
  let depth = 0
  for (let i = open; i < s.length; i++) {
    const c = s[i]
    if (c === '\\') i++
    else if (c === '`') {
      const end = s.indexOf('`', i + 1)
      if (end > 0) i = end
    } else if (c === '[') depth++
    else if (c === ']' && --depth === 0) return i
  }
  return -1
}

/** "(url "title")" right at `at`: the URL and the index after ")"; null if not a link target. */
function linkTarget(s: string, at: number): { url: string; end: number } | null {
  if (s[at] !== '(') return null
  let depth = 0
  for (let i = at; i < s.length; i++) {
    if (s[i] === '\\') i++
    else if (s[i] === '(') depth++
    else if (s[i] === ')' && --depth === 0) {
      const inner = s.slice(at + 1, i).trim()
      const url = inner.replace(/\s+(?:"[^"]*"|'[^']*')$/, '') // drop an optional title
      return { url, end: i + 1 }
    }
  }
  return null
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/** Closing delimiter for emphasis starting after `from`; -1 if none. */
function findCloser(s: string, delim: string, from: number): number {
  for (let i = from; i < s.length; i++) {
    const c = s[i]
    if (c === '\\') {
      i++
      continue
    }
    if (c === '`') {
      const end = s.indexOf('`', i + 1)
      if (end > 0) i = end
      continue
    }
    if (s.startsWith(delim, i) && !/\s/.test(s[i - 1] ?? ' ')) {
      if (delim.length === 1 && (s[i + 1] === delim || s[i - 1] === delim)) {
        if (s[i + 1] === delim) i++ // part of a ** run inside *…*
        continue
      }
      if (delim[0] === '_' && isWordChar(s[i + delim.length])) continue // snake_case_words
      return i
    }
  }
  return -1
}

/** Parse inline Markdown (one paragraph / cell / heading; "\n" = soft break). */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => {
    if (buf) textWithAutolinks(buf, out)
    buf = ''
  }
  let i = 0
  while (i < src.length) {
    const c = src[i]
    // escapes and hard breaks
    if (c === '\\') {
      const n = src[i + 1]
      if (n === '\n') {
        flush()
        out.push({ type: 'br' })
        i += 2
        continue
      }
      if (n && ESCAPABLE.includes(n)) {
        // an escaped char never starts markup; keep it out of autolinking too
        flush()
        pushText(out, n)
        i += 2
        continue
      }
    }
    if (c === '\n') {
      const hard = / {2,}$/.test(buf)
      buf = buf.replace(/ +$/, '')
      if (hard) {
        flush()
        out.push({ type: 'br' })
      } else buf += ' '
      i++
      continue
    }
    // `code`
    if (c === '`') {
      const run = /^`+/.exec(src.slice(i))![0]
      const end = src.indexOf(run, i + run.length)
      if (end > 0 && src[end + run.length] !== '`') {
        flush()
        let text = src.slice(i + run.length, end).replace(/\n/g, ' ')
        if (/^ .*\S.* $/.test(text)) text = text.slice(1, -1)
        out.push({ type: 'code', text })
        i = end + run.length
        continue
      }
      buf += run
      i += run.length
      continue
    }
    // ![alt](src) and [text](href)
    if ((c === '!' && src[i + 1] === '[') || c === '[') {
      const open = c === '!' ? i + 1 : i
      const close = closingBracket(src, open)
      const target = close > 0 ? linkTarget(src, close + 1) : null
      if (target) {
        const label = src.slice(open + 1, close)
        const url = safeUrl(target.url)
        flush()
        if (c === '!') {
          if (url) out.push({ type: 'image', src: url, alt: label })
          else pushText(out, label)
        } else if (url) out.push({ type: 'link', href: url, children: parseInline(label) })
        else out.push(...parseInline(label)) // unsafe URL: keep only the text
        i = target.end
        continue
      }
    }
    // **strong** / __strong__ / *em* / _em_
    if (c === '*' || c === '_') {
      const double = src[i + 1] === c
      const delim = double ? c + c : c
      const after = src[i + delim.length]
      const leftOk = after !== undefined && !/\s/.test(after) && !(c === '_' && isWordChar(src[i - 1]))
      const close = leftOk ? findCloser(src, delim, i + delim.length + 1) : -1
      if (close > 0) {
        flush()
        const children = parseInline(src.slice(i + delim.length, close))
        out.push(double ? { type: 'strong', children } : { type: 'em', children })
        i = close + delim.length
        continue
      }
      buf += delim
      i += delim.length
      continue
    }
    buf += c
    i++
  }
  flush()
  return out
}

/** Plain text of inline nodes (heading ids, table of contents, alt texts). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text':
        case 'code':
          return n.text
        case 'image':
          return n.alt
        case 'br':
          return ' '
        default:
          return inlineText(n.children)
      }
    })
    .join('')
}

// ───────────────────────── blocks ─────────────────────────

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)/
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const QUOTE = /^ {0,3}> ?/
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*))?$/
const TABLE_DELIM = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/

const isBlank = (line: string) => line.trim() === ''
const indentOf = (line: string) => /^ */.exec(line.replace(/\t/g, '    '))![0].length

function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|'
      i++
    } else if (c === '`') {
      inCode = !inCode
      cur += c
    } else if (c === '|' && !inCode) {
      cells.push(cur.trim())
      cur = ''
    } else cur += c
  }
  cells.push(cur.trim())
  return cells
}

const isTableStart = (lines: string[], i: number) =>
  lines[i].includes('|') && i + 1 < lines.length && TABLE_DELIM.test(lines[i + 1]) && lines[i + 1].includes('-')

/** A line that ends a paragraph because it starts another block. */
function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i]
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || LIST_ITEM.test(line) || isTableStart(lines, i)
}

interface Ctx {
  ids: Map<string, number>
}

/** Heading anchor: lower-case words joined by "-", unique within the document. */
function headingId(text: string, ctx: Ctx): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'section'
  const n = (ctx.ids.get(base) ?? 0) + 1
  ctx.ids.set(base, n)
  return n === 1 ? base : `${base}-${n}`
}

function parseLines(lines: string[], ctx: Ctx): Block[] {
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line)) {
      i++
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const marker = fence[1]
      const indent = indentOf(line)
      const body: string[] = []
      i++
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`).test(lines[i])) {
        body.push(lines[i].replace(new RegExp(`^ {0,${indent}}`), ''))
        i++
      }
      i++ // closing fence (or end of input)
      blocks.push({ type: 'code', lang: fence[2] ?? '', text: body.join('\n') })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const children = parseInline(heading[2] ?? '')
      const text = inlineText(children).trim()
      const level = Math.min(3, Math.max(1, heading[1].length)) as 1 | 2 | 3
      blocks.push({ type: 'heading', level, id: headingId(text, ctx), children, text })
      i++
      continue
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    if (QUOTE.test(line)) {
      const inner: string[] = []
      while (i < lines.length && !isBlank(lines[i])) {
        if (QUOTE.test(lines[i])) inner.push(lines[i].replace(QUOTE, ''))
        else if (inner.length && !startsBlock(lines, i)) inner.push(lines[i]) // lazy continuation
        else break
        i++
      }
      blocks.push({ type: 'quote', children: parseLines(inner, ctx) })
      continue
    }

    if (isTableStart(lines, i)) {
      const head = splitRow(line)
      const align = splitRow(lines[i + 1]).map((d): Align =>
        d.startsWith(':') && d.endsWith(':') ? 'center' : d.endsWith(':') ? 'right' : d.startsWith(':') ? 'left' : null,
      )
      i += 2
      const rows: Inline[][][] = []
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
        const cells = splitRow(lines[i])
        rows.push(head.map((_, c) => parseInline(cells[c] ?? '')))
        i++
      }
      blocks.push({ type: 'table', align: head.map((_, c) => align[c] ?? null), head: head.map((h) => parseInline(h)), rows })
      continue
    }

    const item = LIST_ITEM.exec(line)
    if (item) {
      const baseIndent = item[1].length
      const ordered = /\d/.test(item[2])
      const start = ordered ? parseInt(item[2], 10) : 1
      const items: Block[][] = []
      while (i < lines.length) {
        const m = LIST_ITEM.exec(lines[i])
        if (!m || m[1].length !== baseIndent || /\d/.test(m[2]) !== ordered) break
        // the item's own lines: its first line + everything indented under it (or lazily continuing it)
        const contentIndent = m[1].length + m[2].length + 1
        const own = [m[3] ?? '']
        i++
        while (i < lines.length) {
          const l = lines[i]
          if (isBlank(l)) {
            // a blank line ends the item unless indented content follows
            let j = i + 1
            while (j < lines.length && isBlank(lines[j])) j++
            if (j < lines.length && indentOf(lines[j]) > baseIndent) {
              while (i < j) own.push(lines[i++].trim())
              continue
            }
            break
          }
          const ind = indentOf(l)
          if (ind > baseIndent) {
            own.push(l.replace(/\t/g, '    ').slice(Math.min(ind, contentIndent, baseIndent + 4)))
            i++
            continue
          }
          if (startsBlock(lines, i) || isBlank(own[own.length - 1] ?? '')) break
          own.push(l) // lazy continuation of the item's paragraph
          i++
        }
        items.push(parseLines(own, ctx))
        // blank lines between items of the same list
        let j = i
        while (j < lines.length && isBlank(lines[j])) j++
        const next = j < lines.length ? LIST_ITEM.exec(lines[j]) : null
        if (j > i && next && next[1].length === baseIndent && /\d/.test(next[2]) === ordered) i = j
      }
      blocks.push({ type: 'list', ordered, start, items })
      continue
    }

    // paragraph
    const para: string[] = [line]
    i++
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) para.push(lines[i++])
    blocks.push({ type: 'paragraph', children: parseInline(para.map((l) => l.replace(/^ +/, '')).join('\n')) })
  }
  return blocks
}

/** Parse a Markdown document into blocks. */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
  return parseLines(lines, { ids: new Map() })
}

/** The ## headings, for a table of contents. */
export function tableOfContents(blocks: Block[]): { id: string; text: string }[] {
  return blocks.flatMap((b) => (b.type === 'heading' && b.level === 2 ? [{ id: b.id, text: b.text }] : []))
}
