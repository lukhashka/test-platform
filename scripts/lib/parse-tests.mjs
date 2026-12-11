// Parser for test documents: multiple-answer questions and matching tasks.
//
// A question starts with a paragraph "N. text" (literal number) — or a
// Word-numbered list paragraph that is not an option. What follows decides
// its kind:
//   • option paragraphs  → MultiQuestion   (correct = green run colour / "•" glyph)
//   • one or more tables → MatchQuestion   (pairs of left/right cells)
//
// Correctness of an option comes from two independent signals:
//   colour: green-ish run colour = correct, red-ish = wrong (classified by hue)
//   glyph:  "•" (also ●, ▪, ✓) = correct, "o" (also ○, ◦) = wrong
// Colour wins when they disagree (it is what the lecturer visibly marks);
// the disagreement is reported as a warning.

import { parseDocument, cleanText } from './docx.mjs'
import { Issues, classifyColor, stableId, dedupeIds, preview } from './util.mjs'

// ───────────────────────── hint "(три правильні відповіді)" ─────────────────────────

const NUMBER_WORDS = {
  одна: 1, одну: 1, один: 1,
  дві: 2, два: 2,
  три: 3,
  чотири: 4,
  "п'ять": 5,
  шість: 6,
  сім: 7,
  вісім: 8,
  "дев'ять": 9,
  десять: 10,
}

// "(три правильні відповіді)", "(п’ять правильних відповідей)", "(обрати 2 правильні відповіді)" ...
export const HINT_RE =
  /\(\s*(?:[^()]*?\s)?(\d+|[а-яіїєґ]+['’ʼ‘`]?[а-яіїєґ]*)\s+правильн[а-яіїєґ]*\s+відповід[а-яіїєґ]*\s*\)/iu

/** Parse the hint; returns { count, match } or null. count is null for an unknown number word. */
export function parseHint(text) {
  const m = HINT_RE.exec(text)
  if (!m) return null
  return { count: countOfWord(m[1]), word: m[1], match: m[0], index: m.index }
}

/** "три" → 3, "п’ять" → 5, "2" → 2; null for an unknown word. */
export function countOfWord(word) {
  const w = word.toLowerCase().replace(/['’ʼ‘`]/g, "'")
  return /^\d+$/.test(w) ? Number(w) : (NUMBER_WORDS[w] ?? null)
}

/** Remove the hint and tidy what is left: "... є (дві правильні відповіді):" → "... є". */
export function stripHint(text) {
  const h = parseHint(text)
  let s = h ? text.slice(0, h.index) + ' ' + text.slice(h.index + h.match.length) : text
  s = cleanText(s)
    .replace(/\s+([?.!,;:])/g, '$1') // "банкрутства ?" → "банкрутства?"
    .replace(/[\s:]+$/u, '') // dangling ":"
  return s
}

// ───────────────────────── paragraphs ─────────────────────────

const QUESTION_NUM_RE = /^\s*(\d{1,3})\s*[.)]\s*(?=\S)/u
const CORRECT_GLYPHS = '•●▪■✓✔'
const WRONG_GLYPHS = 'oо○◦□' // includes Cyrillic "о"
const GLYPH_RE = new RegExp(`^\\s*([${CORRECT_GLYPHS}${WRONG_GLYPHS}])(?:\\s+|$)`, 'u')

/** Colour verdict of a paragraph by character count: { verdict, mixed } */
function colourVerdict(p) {
  const count = { green: 0, red: 0, none: 0 }
  for (const r of p.runs) {
    const n = r.text.replace(/\s/g, '').length
    if (!n) continue
    count[classifyColor(r.color) ?? 'none'] += n
  }
  const total = count.green + count.red + count.none
  if (!total || count.green + count.red === 0) return { verdict: null, mixed: false, count }
  const verdict = count.green >= count.red ? 'green' : 'red'
  const mixed = (count.green > 0 && count.red > 0) || count.none > 0
  return { verdict, mixed, count }
}

function glyphOf(text) {
  const m = GLYPH_RE.exec(text)
  if (!m) return null
  return { glyph: m[1], correct: CORRECT_GLYPHS.includes(m[1]), length: m[0].length }
}

export function isOption(p) {
  if (!cleanText(p.text)) return false
  if (glyphOf(p.text)) return true
  return colourVerdict(p).verdict !== null
}

function isQuestionStart(p) {
  const t = cleanText(p.text)
  if (!t) return false
  // A green/red paragraph is an option even if it happens to start with a number ("5 %").
  if (QUESTION_NUM_RE.test(t) && !glyphOf(t) && colourVerdict(p).verdict === null) return true
  // Word auto-numbered question (no literal number) — only if it is not coloured like an option.
  return p.numbered && !isOption(p) && (parseHint(t) !== null || /^встановіть/i.test(t))
}

/** Strip a trailing "." from an option unless it ends an abbreviation ("1980 р."). */
export function tidyChoice(s) {
  let t = cleanText(s).replace(/[;,]+$/u, '')
  const m = /(\S+)\.$/u.exec(t)
  if (m && m[1].replace(/[^\p{L}]/gu, '').length > 3) t = t.slice(0, -1)
  return t.trim()
}

// ───────────────────────── match tables ─────────────────────────

/** "економічна конкуренція – це " → "економічна конкуренція"; "… розрізняють:" → "… розрізняють" */
export function tidyLeft(s) {
  return cleanText(s)
    .replace(/\s*[–—-]\s*це\s*$/u, '')
    .replace(/\s+це\s*$/u, '')
    .replace(/\s*[–—-]\s*$/u, '')
    .replace(/\s*:\s*$/u, '')
    .trim()
}

/**
 * Turn the tables of one task into pairs + distractors.
 * Supports two layouts:
 *   A) rows with ≥2 cells: [left | right]; empty left = distractor
 *   B) single-cell rows alternating left, right, left, right ...; an empty
 *      "left" row followed by a text row = distractor
 */
function readMatchTables(tables, where, issues) {
  const raw = [] // { left, right }
  for (const tbl of tables) {
    let pending = null // layout B: waiting for the right-hand row
    for (const [ri, row] of tbl.rows.entries()) {
      const cells = row.cells.map((c) => cleanText(c.text))
      if (cells.length >= 2) {
        if (pending !== null) {
          issues.error(where, `table row ${ri + 1}: two-column row after an unpaired single-cell row "${preview(pending)}"`)
          pending = null
        }
        const nonEmpty = cells.filter(Boolean)
        if (!nonEmpty.length) continue
        if (cells.length > 2) issues.warn(where, `table row ${ri + 1} has ${cells.length} cells; using the first two`)
        raw.push({ left: cells[0], right: cells[1], row: ri + 1 })
      } else {
        const text = cells[0] ?? ''
        if (pending === null) pending = text
        else {
          raw.push({ left: pending, right: text, row: ri + 1 })
          pending = null
        }
      }
    }
    if (pending !== null) {
      if (pending) issues.error(where, `table ends with an unpaired row "${preview(pending)}" (rows must alternate concept / definition)`)
    }
  }

  const pairs = []
  const distractors = []
  for (const { left, right, row } of raw) {
    if (!left && !right) continue
    if (!left) {
      distractors.push(cleanText(right))
      continue
    }
    if (!right) {
      issues.error(where, `table row ${row}: "${preview(left)}" has no matching definition`)
      continue
    }
    let r = cleanText(right)
    if (/^це\s/u.test(r)) {
      r = r.replace(/^це\s+/u, '')
      issues.note(where, `stripped a leading "це" from the definition of "${preview(tidyLeft(left), 40)}"`)
    }
    pairs.push({ left: tidyLeft(left), right: r })
  }
  return { pairs, distractors }
}

// ───────────────────────── main ─────────────────────────

/**
 * Parse a test document (multi and/or match questions).
 * @param {string} documentXml  word/document.xml
 * @param {{ stylesXml?: string|null, issues?: Issues, overrides?: Override[] }} [opts]
 * @returns {{ questions: import('../../src/types').Question[], issues: Issues, kinds: Record<string, number> }}
 *
 * @typedef {{ number: number, prompt?: string, expectedCount?: number, reason: string }} Override
 *   A deliberate, documented correction from the manifest for a source
 *   inconsistency (e.g. the hint says "дві" but three options are green).
 *   It never changes which options are correct; it only sets expectedCount.
 */
export function parseTests(documentXml, opts = {}) {
  const issues = opts.issues ?? new Issues()
  const overrides = (opts.overrides ?? []).map((o) => ({ ...o, used: 0 }))
  const blocks = parseDocument(documentXml, opts)

  // 1. group blocks into question chunks
  const chunks = []
  let cur = null
  const preamble = []
  let autoNumber = 0
  for (const b of blocks) {
    if (b.type === 'p' && isQuestionStart(b)) {
      const t = cleanText(b.text)
      const m = QUESTION_NUM_RE.exec(t)
      autoNumber = m ? Number(m[1]) : autoNumber + 1
      cur = { number: autoNumber, head: [m ? t.slice(m[0].length) : t], options: [], tables: [], stray: [], at: b.index }
      chunks.push(cur)
      continue
    }
    if (!cur) {
      if (b.type === 'p' && cleanText(b.text)) preamble.push(cleanText(b.text))
      else if (b.type === 'tbl') issues.error(`block ${b.index}`, 'table before the first numbered question — it belongs to no question')
      continue
    }
    if (b.type === 'tbl') {
      cur.tables.push(b)
      continue
    }
    if (!cleanText(b.text)) continue
    if (isOption(b)) cur.options.push(b)
    else if (!cur.options.length && !cur.tables.length) cur.head.push(cleanText(b.text)) // prompt continues
    else cur.stray.push(cleanText(b.text))
  }
  if (preamble.length) issues.note('header', `ignored text before question 1: ${preamble.map((s) => `"${preview(s, 40)}"`).join(', ')}`)

  // 2. build questions
  const questions = []
  const seenNumbers = new Map()
  for (const c of chunks) {
    const where = `Q${c.number}`
    if (seenNumbers.has(c.number)) {
      issues.warn(where, `question number ${c.number} appears more than once in the document (kept as printed; ids stay unique)`)
    }
    seenNumbers.set(c.number, true)
    for (const s of c.stray) issues.warn(where, `unrecognised paragraph after the options (ignored): "${preview(s)}"`)
    const headText = c.head.join(' ')

    if (c.tables.length && c.options.length) {
      issues.error(where, 'question has both options and a table — cannot tell its kind')
      continue
    }
    if (c.tables.length) {
      questions.push(buildMatch(c, headText, where, issues))
    } else if (c.options.length) {
      const ov = overrides.filter((o) => o.number === c.number && (!o.prompt || headText.includes(o.prompt)))
      for (const o of ov) o.used++
      const q = buildMulti(c, headText, where, issues, ov.length === 1 ? ov[0] : null)
      if (q) questions.push(q)
    } else {
      issues.error(where, `question has no options and no table: "${preview(headText)}"`)
    }
  }

  for (const o of overrides) {
    if (o.used === 0)
      issues.error(`Q${o.number}`, `manifest override${o.prompt ? ` (prompt "${o.prompt}")` : ''} matches no multiple-answer question — remove it if the document was fixed`)
    else if (o.used > 1) issues.error(`Q${o.number}`, `manifest override matches ${o.used} questions with this number — add "prompt" to disambiguate`)
  }
  if (new Set(overrides.map((o) => `${o.number}|${o.prompt ?? ''}`)).size !== overrides.length)
    issues.error('manifest', 'two overrides target the same question')

  dedupeIds(questions, (msg, q) => issues.warn(`Q${q.number}`, msg))
  const kinds = { multi: 0, match: 0 }
  for (const q of questions) kinds[q.kind]++
  return { questions, issues, kinds }
}

function buildMulti(c, headText, where, issues, override) {
  const hint = parseHint(headText)
  if (hint && hint.count === null && override?.expectedCount === undefined)
    issues.error(where, `cannot read the number in the hint "${hint.match}"`)
  const prompt = stripHint(headText)

  const choices = []
  for (const [i, p] of c.options.entries()) {
    const id = String.fromCharCode(97 + i) // a, b, c ...
    const g = glyphOf(p.text)
    const col = colourVerdict(p)
    const text = tidyChoice(g ? p.text.slice(g.length) : p.text)
    const label = `option ${id}) "${preview(text, 50)}"`
    if (col.mixed && col.verdict) issues.warn(where, `${label} has mixed colours; using the majority (${col.verdict})`)
    let correct
    if (col.verdict && g) {
      correct = col.verdict === 'green'
      if (correct !== g.correct)
        issues.warn(where, `${label}: colour says ${col.verdict === 'green' ? 'correct' : 'wrong'} but glyph "${g.glyph}" says ${g.correct ? 'correct' : 'wrong'} — using the colour`)
    } else if (col.verdict) correct = col.verdict === 'green'
    else if (g) {
      correct = g.correct
      issues.note(where, `${label} has no green/red colour; correctness taken from glyph "${g.glyph}"`)
    } else {
      issues.error(where, `${label}: cannot tell whether it is correct (no colour, no bullet glyph)`)
      correct = false
    }
    if (!text) issues.error(where, `option ${id}) is empty`)
    choices.push({ id, text, correct })
  }

  const nCorrect = choices.filter((ch) => ch.correct).length
  let expectedCount = hint?.count ?? nCorrect
  if (!hint) issues.note(where, `no "(N правильні відповіді)" hint; expectedCount = ${nCorrect} (number of green options)`)
  const overridden = override?.expectedCount !== undefined
  if (overridden) {
    issues.warn(
      where,
      `manifest override: expectedCount = ${override.expectedCount} (document hint: ${hint ? `"${hint.match}"` : 'none'}; green options: ${nCorrect}). Reason: ${override.reason}`,
    )
    expectedCount = override.expectedCount
  }
  if (nCorrect === 0) issues.error(where, 'no correct option (nothing is green / "•")')
  else if (expectedCount !== nCorrect)
    issues.error(
      where,
      overridden
        ? `manifest override sets expectedCount ${expectedCount} but ${nCorrect} option(s) are marked correct`
        : `hint says ${hint?.count} correct ("${hint?.word}") but ${nCorrect} option(s) are marked correct — check the answer key (see "overrides" in docs/ADDING_TESTS.md)`,
    )
  if (choices.length < 2) issues.error(where, `only ${choices.length} option(s)`)
  const dupText = choices.map((ch) => ch.text.toLowerCase()).filter((t, i, a) => a.indexOf(t) !== i)
  if (dupText.length) issues.warn(where, `duplicate option text: ${dupText.map((t) => `"${preview(t, 40)}"`).join(', ')}`)

  return {
    id: stableId('q_', [prompt, ...choices.map((ch) => ch.text).sort()]),
    kind: 'multi',
    number: c.number,
    prompt,
    expectedCount,
    choices,
  }
}

function buildMatch(c, headText, where, issues) {
  const prompt = cleanText(headText)
  const ordered = /послідовн/iu.test(prompt)
  if (c.tables.length > 1) issues.note(where, `${c.tables.length} tables after the prompt; merged into one task`)
  const { pairs, distractors } = readMatchTables(c.tables, where, issues)
  if (pairs.length < 2) issues.error(where, `only ${pairs.length} pair(s) found in the table`)
  if (ordered && distractors.length) issues.warn(where, 'sequence task has distractors — unusual, check the table')
  const lefts = pairs.map((p) => p.left.toLowerCase())
  if (new Set(lefts).size !== lefts.length) issues.error(where, 'two pairs have the same left side')
  const rights = [...pairs.map((p) => p.right), ...distractors].map((r) => r.toLowerCase())
  if (new Set(rights).size !== rights.length) issues.error(where, 'two right-hand options are identical')
  return {
    id: stableId('q_', [prompt, ...pairs.map((p) => p.left).sort()]),
    kind: 'match',
    number: c.number,
    prompt,
    ordered,
    pairs: pairs.map((p, i) => ({ id: `p${i + 1}`, left: p.left, right: p.right })),
    distractors,
  }
}
