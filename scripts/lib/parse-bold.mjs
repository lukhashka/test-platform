// "Bold key" test documents: a question paragraph (ends with "?" or ":")
// followed by its options, one paragraph each; the correct option(s) are
// set in bold. Numbering is irregular in these files (options may be list
// level 1, a separate list, or not numbered at all), so it is ignored.
//
//   1. Який з перелічених інструментів … в режимі реального часу?
//      a. Google Drive
//      b. **Google Docs**
//      c. Google Meet

import { cleanText } from './docx.mjs'
import { isOption, parseHint, stripHint, tidyChoice } from './parse-tests.mjs'
import { Issues, stableId, preview } from './util.mjs'

const LETTER_RE = /[\p{L}\p{N}]/u

/** Share of letters/digits in bold: 1 = the whole paragraph is bold. */
function boldShare(p) {
  let all = 0
  let bold = 0
  for (const r of p.runs) {
    const n = [...r.text].filter((ch) => LETTER_RE.test(ch)).length
    all += n
    if (r.bold) bold += n
  }
  return all ? bold / all : 0
}

const isBoldOption = (p) => boldShare(p) >= 0.8
const isQuestion = (p) => /[?:]\s*$/u.test(cleanText(p.text)) && boldShare(p) < 0.2

/** True for a document in this format (and in none of the coloured / table / styled ones). */
export function usesBoldKey(blocks) {
  const paras = blocks.filter((b) => b.type === 'p' && cleanText(b.text))
  if (blocks.some((b) => b.type === 'tbl') || paras.some(isOption)) return false
  let questions = 0
  let boldOptions = 0
  for (const p of paras) {
    if (isQuestion(p)) questions++
    else if (isBoldOption(p)) boldOptions++
  }
  return questions >= 3 && boldOptions >= 3
}

export function parseBoldTests(blocks, opts = {}) {
  const issues = opts.issues ?? new Issues()
  const chunks = []
  let cur = null
  for (const b of blocks) {
    if (b.type !== 'p') continue
    const text = cleanText(b.text)
    if (!text) continue
    if (isQuestion(b)) {
      cur = { number: chunks.length + 1, stem: text, items: [] }
      chunks.push(cur)
      continue
    }
    if (!cur) {
      issues.warn(`block ${b.index}`, `text before the first question (ignored): "${preview(text)}"`)
      continue
    }
    const share = boldShare(b)
    if (share > 0.2 && share < 0.8) issues.warn(`Q${cur.number}`, `option is partly bold, read as ${share >= 0.5 ? 'correct' : 'wrong'}: "${preview(text)}"`)
    cur.items.push({ text, correct: share >= 0.5 })
  }

  const questions = chunks.map((c) => {
    const where = `Q${c.number}`
    const choices = c.items.map((it, i) => ({ id: String.fromCharCode(97 + i), text: tidyChoice(it.text), correct: it.correct }))
    const nCorrect = choices.filter((ch) => ch.correct).length
    const hint = parseHint(c.stem)
    const expectedCount = hint?.count ?? nCorrect
    const prompt = stripHint(c.stem)
    if (choices.length < 2) issues.error(where, `only ${choices.length} option(s): "${preview(c.stem)}"`)
    if (nCorrect === 0) issues.error(where, `no bold (correct) option: "${preview(c.stem)}"`)
    else if (expectedCount !== nCorrect) issues.error(where, `the question asks for ${expectedCount} answer(s) but ${nCorrect} option(s) are bold`)
    return {
      id: stableId('q_', [prompt, ...choices.map((ch) => ch.text).sort()]),
      kind: 'multi',
      number: c.number,
      prompt,
      expectedCount,
      choices,
    }
  })
  return { questions, kinds: { multi: questions.length, match: 0, gap: 0 } }
}

// ───────────────────────── documents without marked answers ─────────────────────────
//
// Some files come without any answer marks. A separate key file
// (manifest "answerKey", e.g. tests-level-2.key.json) then names, for each
// question, the start of its text and the starts of its correct options.
// Questions are found by those starts, so the document's own layout does
// not matter; every other non-empty paragraph is an option.

const norm = (s) => cleanText(s).toLowerCase().replace(/['’ʼ‘`]/g, "'").replace(/\s+/g, ' ').trim()

/**
 * @param {any[]} blocks
 * @param {{ answers: { question: string, answers: string[], confidence?: string, why?: string }[] }} key
 */
export function parseKeyedTests(blocks, key, opts = {}) {
  const issues = opts.issues ?? new Issues()
  const entries = Array.isArray(key?.answers) ? key.answers : []
  if (!entries.length) issues.error('answerKey', 'the answer key has no "answers"')
  const used = new Set()
  const chunks = []
  let cur = null
  for (const b of blocks) {
    if (b.type !== 'p') continue
    const text = cleanText(b.text)
    if (!text) continue
    const ki = entries.findIndex((e, i) => !used.has(i) && norm(text).startsWith(norm(e.question)))
    if (ki >= 0) {
      used.add(ki)
      cur = { number: chunks.length + 1, stem: text, entry: entries[ki], items: [] }
      chunks.push(cur)
      continue
    }
    if (!cur) {
      issues.warn(`block ${b.index}`, `text before the first keyed question (ignored): "${preview(text)}"`)
      continue
    }
    cur.items.push(text)
  }
  entries.forEach((e, i) => {
    if (!used.has(i)) issues.error('answerKey', `question not found in the document: "${preview(e.question)}"`)
  })

  const questions = chunks.map((c) => {
    const where = `Q${c.number}`
    const wanted = c.entry.answers.map(norm)
    const choices = c.items.map((t, i) => ({
      id: String.fromCharCode(97 + i),
      text: tidyChoice(t),
      correct: wanted.some((w) => norm(t).startsWith(w)),
    }))
    for (const w of wanted) {
      const hits = c.items.filter((t) => norm(t).startsWith(w)).length
      if (hits !== 1) issues.error(where, `key answer "${preview(w, 40)}" matches ${hits} options`)
    }
    const hint = parseHint(c.stem)
    const nCorrect = choices.filter((ch) => ch.correct).length
    const prompt = stripHint(c.stem)
    const expectedCount = hint?.count ?? nCorrect
    if (expectedCount !== nCorrect) issues.error(where, `the question asks for ${expectedCount} answer(s) but the key gives ${nCorrect}`)
    if (choices.length < 2) issues.error(where, `only ${choices.length} option(s)`)
    const q = {
      id: stableId('q_', [prompt, ...choices.map((ch) => ch.text).sort()]),
      kind: 'multi',
      number: c.number,
      prompt,
      expectedCount,
      choices,
    }
    if (c.entry.why) q.explanation = c.entry.why
    if (c.entry.confidence) q.confidence = c.entry.confidence
    return q
  })
  return { questions, kinds: { multi: questions.length, match: 0, gap: 0 } }
}
