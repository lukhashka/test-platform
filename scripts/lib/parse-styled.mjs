// Parser for the style-based ("Moodle question") Word template.
//
// Nothing is numbered or coloured by hand: every paragraph carries a named
// paragraph style, and the parser goes by the style NAME (w:name in
// styles.xml), never by styleId, which differs between files ("a0", "ac", …).
//
//   ПитЗВибором          multiple choice stem: "Оберіть три правильні відповіді: Які із …?"
//     ПравВідповідь        correct option        (one paragraph each, after the stem)
//     НеправВідповідь      wrong option
//   ПитПропущСлово       fill in the blank: one paragraph "Вставте пропущене слово: … ⟦gap⟧ …"
//                        the gap = runs with the character style «Пропуск» that are still
//                        boxed (see isGapRun); any stem paragraph with such runs is a gap question
//   ПитНаВідповідність   matching stem: "Встановіть відповідність:" / "Встановіть послідовність …:"
//     Твердження           left item
//     ВідповідьНаТвердж    its right item (the paragraph right after); after an EMPTY
//                          Твердження it is an extra right option (distractor)
//   Коментар для тесту, empty paragraphs: ignored
//
// Questions have no printed numbers: they are numbered 1..N in document order.

import { cleanText } from './docx.mjs'
import { Issues, stableId, dedupeIds, preview } from './util.mjs'
import { countOfWord, stripHint, parseHint, tidyChoice, tidyLeft } from './parse-tests.mjs'

export const STYLE = {
  multi: 'ПитЗВибором',
  gap: 'ПитПропущСлово',
  match: 'ПитНаВідповідність',
  correct: 'ПравВідповідь',
  wrong: 'НеправВідповідь',
  left: 'Твердження',
  right: 'ВідповідьНаТвердж',
  comment: 'Коментар для тесту',
  gapRun: 'Пропуск',
}

/** Stem styles of the template; other "Пит…" styles (ПитЧислове, ПитКороткаВідп, …) are unsupported. */
const STEM_STYLES = [STYLE.multi, STYLE.gap, STYLE.match]
const isStem = (p) => p.type === 'p' && typeof p.styleName === 'string' && p.styleName.startsWith('Пит')

/** True if the document is written in the styled template (some stem paragraph has text). */
export function usesStyledTemplate(blocks) {
  return blocks.some((b) => b.type === 'p' && STEM_STYLES.includes(b.styleName) && cleanText(b.text))
}

/** Number of non-empty stem paragraphs (for the detector's report). */
export function countStyledStems(blocks) {
  return blocks.filter((b) => isStem(b) && cleanText(b.text)).length
}

/**
 * A run is part of the gap if it has the «Пропуск» character style and the
 * box of that style has not been removed by direct formatting. Authors
 * sometimes apply «Пропуск» to a whole sentence and then strip the box
 * (w:bdr w:val="none", w:shd w:fill="auto") from everything but the answer.
 */
export function isGapRun(r) {
  if (r.charStyle !== STYLE.gapRun) return false
  const bordered = Boolean(r.border) && r.border !== 'none' && r.border !== 'nil'
  const shaded = Boolean(r.fill) && r.fill !== 'AUTO' && r.fill !== 'NONE'
  return bordered || shaded
}

/** Whitespace → single spaces, like cleanText but without trimming the ends. */
const squash = (s) => cleanText(`\u0001${s}\u0001`).slice(1, -1)

const GAP_EDGE = /^[\s.,;:!?«»"'()–—-]+|[\s.,;:!?«»"'()–—-]+$/gu
const GAP_LEAD_RE = /^\s*(Вставте[^:]*?)\s*:\s*/u
const DEFAULT_GAP_PROMPT = 'Вставте пропущене слово'
// "Оберіть три правильні відповіді:" at the start of a multiple-choice stem
const CHOOSE_LEAD_RE = /^\s*(?:Оберіть|Виберіть|Обрати)\s+(\d+|[а-яіїєґ]+['’ʼ‘`]?[а-яіїєґ]*)\s+правильн[а-яіїєґ]*\s+відповід[а-яіїєґ]*\s*:?\s*/iu

/**
 * Parse a document in the styled template.
 * @param {ReturnType<import('./docx.mjs').parseDocument>} blocks
 * @param {{ issues?: Issues }} [opts]
 * @returns {{ questions: import('../../src/types').Question[], issues: Issues, kinds: { multi: number, match: number, gap: number } }}
 */
export function parseStyledTests(blocks, opts = {}) {
  const issues = opts.issues ?? new Issues()

  // 1. group paragraphs into question chunks
  const chunks = []
  let cur = null
  for (const b of blocks) {
    if (b.type === 'tbl') {
      issues.warn(cur ? `Q${cur.number}` : `block ${b.index}`, 'table in a styled-template document (ignored)')
      continue
    }
    const text = cleanText(b.text)
    const name = b.styleName
    if (isStem(b)) {
      if (!text) continue // the template leaves empty stem paragraphs between questions
      const hasGap = b.runs.some(isGapRun)
      const kind = hasGap ? 'gap' : name === STYLE.multi ? 'multi' : name === STYLE.match ? 'match' : name === STYLE.gap ? 'gap' : null
      cur = { number: chunks.length + 1, kind, stem: b, items: [] }
      chunks.push(cur)
      const where = `Q${cur.number}`
      if (!kind) issues.error(where, `unsupported question style "${name}": "${preview(text)}"`)
      else if (hasGap && name !== STYLE.gap) issues.note(where, `paragraph style is "${name}" but it has a «${STYLE.gapRun}» gap — read as a fill-in-the-blank question`)
      continue
    }
    if (name === STYLE.left || name === STYLE.right) {
      if (cur?.kind === 'match') cur.items.push({ side: name === STYLE.left ? 'left' : 'right', text, index: b.index })
      else if (text) issues.error(cur ? `Q${cur.number}` : `block ${b.index}`, `"${name}" paragraph outside a matching task: "${preview(text)}"`)
      continue
    }
    if (!text) continue
    if (name === STYLE.correct || name === STYLE.wrong) {
      if (cur?.kind === 'multi') cur.items.push({ correct: name === STYLE.correct, text })
      else issues.error(cur ? `Q${cur.number}` : `block ${b.index}`, `answer option outside a multiple-choice question: "${preview(text)}"`)
      continue
    }
    if (name === STYLE.comment) {
      issues.note(cur ? `Q${cur.number}` : 'header', `ignored comment: "${preview(text)}"`)
      continue
    }
    issues.warn(cur ? `Q${cur.number}` : 'header', `unrecognised paragraph (style "${name ?? b.style ?? 'Normal'}") ignored: "${preview(text)}"`)
  }

  // 2. build questions
  const questions = []
  for (const c of chunks) {
    const where = `Q${c.number}`
    let q = null
    if (c.kind === 'gap') q = buildGap(c, where, issues)
    else if (c.kind === 'multi') q = buildMulti(c, where, issues)
    else if (c.kind === 'match') q = buildMatch(c, where, issues)
    if (q) questions.push(q)
  }

  dedupeIds(questions, (msg, q) => issues.warn(`Q${q.number}`, msg))
  const kinds = { multi: 0, match: 0, gap: 0 }
  for (const q of questions) kinds[q.kind]++
  return { questions, issues, kinds }
}

// ───────────────────────── fill in the blank ─────────────────────────

function buildGap(c, where, issues) {
  const runs = c.stem.runs
  // Gap groups: consecutive gap runs, absorbing whitespace-only runs between them.
  const groups = []
  let open = null
  for (const [i, r] of runs.entries()) {
    if (isGapRun(r)) {
      if (open && runs.slice(open.end + 1, i).every((x) => !x.text.trim())) open.end = i
      else groups.push((open = { start: i, end: i }))
    }
  }
  const full = cleanText(c.stem.text)
  if (groups.length !== 1) {
    issues.error(where, `expected exactly one «${STYLE.gapRun}» gap, found ${groups.length}: "${preview(full)}"`)
    return null
  }
  const g = groups[0]
  const join = (a, b) => runs.slice(a, b).map((r) => r.text).join('')
  let before = join(0, g.start)
  let gap = join(g.start, g.end + 1)
  let after = join(g.end + 1, runs.length)

  // punctuation / spaces caught in the gap box go back to the sentence
  const lead = /^[\s.,;:!?«»"'()–—-]+/u.exec(gap)?.[0] ?? ''
  const trail = /[\s.,;:!?«»"'()–—-]+$/u.exec(gap.slice(lead.length))?.[0] ?? ''
  before += lead
  after = trail + after
  gap = cleanText(gap.replace(GAP_EDGE, ''))
  if (!gap) {
    issues.error(where, `the gap is empty: "${preview(full)}"`)
    return null
  }

  let prompt = DEFAULT_GAP_PROMPT
  const m = GAP_LEAD_RE.exec(before)
  if (m) {
    prompt = cleanText(m[1])
    before = before.slice(m[0].length)
  } else {
    issues.note(where, `no "Вставте …:" instruction; prompt set to "${DEFAULT_GAP_PROMPT}"`)
  }
  before = squash(before).trimStart()
  after = squash(after).trimEnd().replace(/\s+([.!?])$/u, '$1') // "організації ." → "організації."

  return {
    id: stableId('q_', [prompt, before, gap, after]),
    kind: 'gap',
    number: c.number,
    prompt,
    before,
    after,
    answers: [gap],
  }
}

// ───────────────────────── multiple choice ─────────────────────────

function buildMulti(c, where, issues) {
  const stem = cleanText(c.stem.text)
  let count = null
  let prompt
  const lead = CHOOSE_LEAD_RE.exec(stem)
  if (lead) {
    count = countOfWord(lead[1])
    if (count === null) issues.error(where, `cannot read the number in "${cleanText(lead[0])}"`)
    prompt = stripHint(stem.slice(lead[0].length))
  } else {
    const hint = parseHint(stem)
    if (hint) {
      count = hint.count
      if (count === null) issues.error(where, `cannot read the number in the hint "${hint.match}"`)
    }
    prompt = stripHint(stem)
  }

  const choices = c.items.map((it, i) => ({ id: String.fromCharCode(97 + i), text: tidyChoice(it.text), correct: it.correct }))
  const nCorrect = choices.filter((ch) => ch.correct).length
  if (!lead && count === null) issues.note(where, `no "Оберіть N правильні відповіді" lead-in; expectedCount = ${nCorrect} (number of «${STYLE.correct}» options)`)
  const expectedCount = count ?? nCorrect
  if (choices.length < 2) issues.error(where, `only ${choices.length} option(s): "${preview(stem)}"`)
  if (nCorrect === 0) issues.error(where, `no «${STYLE.correct}» option`)
  else if (expectedCount !== nCorrect) issues.error(where, `the stem asks for ${expectedCount} correct answer(s) but ${nCorrect} option(s) are «${STYLE.correct}»`)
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

// ───────────────────────── matching / sequence ─────────────────────────

const ORDINALS = ['Перше', 'Друге', 'Третє', 'Четверте', "П'яте", 'Шосте', 'Сьоме', 'Восьме', "Дев'яте", 'Десяте']
/** Left label of the n-th place in a sequence task ("Перше місце", …). */
export const placeLabel = (n) => `${ORDINALS[n - 1] ?? `${n}-е`} місце`

function buildMatch(c, where, issues) {
  const prompt = cleanText(c.stem.text).replace(/\s+:/gu, ':') // "відповідність :" → "відповідність:"
  const ordered = /послідовн/iu.test(prompt)

  const raw = [] // { left, right }
  const distractors = []
  let pending = null // text of the last Твердження waiting for its answer ('' = empty)
  const dropUnmatched = () => {
    if (pending) issues.warn(where, `«${STYLE.left}» "${preview(pending)}" has no «${STYLE.right}» after it — dropped (cannot be represented)`)
  }
  for (const it of c.items) {
    if (it.side === 'left') {
      dropUnmatched()
      pending = it.text
      continue
    }
    if (!it.text) continue // empty answer paragraph left by the template
    if (pending === null) {
      issues.warn(where, `«${STYLE.right}» "${preview(it.text)}" follows no «${STYLE.left}» — used as an extra option`)
      distractors.push(it.text)
    } else if (!pending) distractors.push(it.text)
    else raw.push({ left: pending, right: it.text })
    pending = null
  }
  dropUnmatched()

  let pairs
  if (ordered) {
    // right sides are positions "1", "2", …; left sides are the items to order
    const bad = raw.filter((p) => !/^\d+$/.test(p.right))
    if (bad.length) {
      issues.error(where, `sequence task: answers must be positions 1, 2, …; got ${bad.map((p) => `"${preview(p.right, 30)}"`).join(', ')}`)
      return null
    }
    const sorted = [...raw].sort((a, b) => Number(a.right) - Number(b.right))
    if (sorted.some((p, i) => Number(p.right) !== i + 1)) {
      issues.error(where, `sequence task: positions are ${sorted.map((p) => p.right).join(', ')}, expected 1..${sorted.length}`)
      return null
    }
    pairs = sorted.map((p, i) => ({ left: placeLabel(i + 1), right: cleanText(p.left) }))
    if (distractors.length) issues.warn(where, 'sequence task has extra options — unusual, check the document')
  } else {
    pairs = raw.map((p) => ({ left: tidyLeft(p.left), right: p.right }))
  }

  if (pairs.length < 2) issues.error(where, `only ${pairs.length} pair(s) found: "${preview(prompt)}"`)
  const lefts = pairs.map((p) => p.left.toLowerCase())
  if (new Set(lefts).size !== lefts.length) issues.error(where, 'two pairs have the same left side')
  const rights = [...pairs.map((p) => p.right), ...distractors].map((r) => r.toLowerCase())
  const dup = [...new Set(rights.filter((r, i) => rights.indexOf(r) !== i))]
  if (dup.length) issues.note(where, `same right-hand text used more than once: ${dup.map((d) => `"${preview(d, 40)}"`).join(', ')} (grading compares text, so either copy is correct)`)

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
