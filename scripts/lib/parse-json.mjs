// Hand-written test sets: a .json file in sources/<subject>/ (kind "set", by extension).
//
// {
//   "$comment": "free text, ignored",
//   "intro": "Shown on the set page above the questions (blank line = new paragraph).",
//   "unverified": true,                   // answers not from the lecturer's key (the site warns)
//   "questions": [
//     { "kind": "multi", "prompt": "…", "choices": [{ "text": "…", "correct": true }, …], "expectedCount": 2 },
//     { "kind": "gap", "prompt": "…", "before": "…", "after": "…", "answers": ["…"], "exact": true },
//     { "kind": "match", "prompt": "…", "pairs": [{ "left": "…", "right": "…" }], "distractors": ["…"] },
//     { "kind": "order", "prompt": "…", "items": ["first", "second", "third"] }
//   ]
// }
//
// Every question may also carry the QuestionExtras of src/types.ts:
// "explanation", "confidence" (high | medium | low), "links" ([{ "label", "href": "https://…" }]), "badge".
// "order" becomes a match question with ordered: true (left = «1-е місце»…, right = item), as the .docx parsers produce.
// Choice ids are a, b, c…; number = 1-based position; ids are content hashes
// computed like the .docx parsers do (prompt + sorted choice texts; prompt + before + answer + after).

import { Issues, stableId, dedupeIds, preview } from './util.mjs'
import { placeLabel } from './parse-styled.mjs'

const TOP_KEYS = ['intro', 'unverified', 'questions']
const EXTRA_KEYS = ['explanation', 'confidence', 'links', 'badge']
const KEYS = {
  multi: ['kind', 'prompt', 'choices', 'expectedCount', ...EXTRA_KEYS],
  gap: ['kind', 'prompt', 'before', 'after', 'answers', 'exact', ...EXTRA_KEYS],
  match: ['kind', 'prompt', 'pairs', 'distractors', ...EXTRA_KEYS],
  order: ['kind', 'prompt', 'items', ...EXTRA_KEYS],
}
const CONFIDENCE = ['high', 'medium', 'low']
const isComment = (k) => k.startsWith('$') || k.startsWith('_')
const isText = (x) => typeof x === 'string' && x.trim() !== ''
const clean = (s) => s.trim()

/**
 * Parse the text of a hand-written set.
 * @param {string} text  JSON source
 * @param {{ issues?: Issues }} [opts]
 * @returns {{ questions: any[], kinds: { multi: number, match: number, gap: number }, intro?: string, unverified?: boolean, issues: Issues }}
 */
export function parseJsonSet(text, opts = {}) {
  const issues = opts.issues ?? new Issues()
  const kinds = { multi: 0, match: 0, gap: 0 }
  const questions = []
  let data
  try {
    data = JSON.parse(text.replace(/^﻿/, ''))
  } catch (e) {
    issues.error('doc', `not valid JSON: ${e.message}`)
    return { questions, kinds, issues }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.questions)) {
    issues.error('doc', 'must be an object with a "questions" array')
    return { questions, kinds, issues }
  }
  for (const k of Object.keys(data)) if (!TOP_KEYS.includes(k) && !isComment(k)) issues.warn('doc', `unknown key "${k}" (typo?) — allowed: ${TOP_KEYS.join(', ')}`)
  if (data.intro !== undefined && !isText(data.intro)) issues.error('doc', '"intro" must be a non-empty string')
  if (data.unverified !== undefined && typeof data.unverified !== 'boolean') issues.error('doc', '"unverified" must be true or false')
  if (data.questions.length === 0) issues.error('doc', '"questions" is empty')

  for (const [i, raw] of data.questions.entries()) {
    const number = i + 1
    const where = `Q${number}`
    const err = (m) => issues.error(where, m)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      err('must be an object')
      continue
    }
    if (!KEYS[raw.kind]) {
      err(`"kind" must be one of ${Object.keys(KEYS).join(', ')} (got ${JSON.stringify(raw.kind)})`)
      continue
    }
    for (const k of Object.keys(raw)) if (!KEYS[raw.kind].includes(k) && !isComment(k)) issues.warn(where, `unknown key "${k}" (typo?) — allowed: ${KEYS[raw.kind].join(', ')}`)
    if (!isText(raw.prompt)) {
      err('"prompt" is required')
      continue
    }
    const prompt = clean(raw.prompt)
    const errorsBefore = issues.errors.length
    let q
    if (raw.kind === 'multi') {
      if (!Array.isArray(raw.choices) || raw.choices.length < 2) {
        err('"choices" must be an array of at least 2 options')
        continue
      }
      const choices = []
      for (const [ci, c] of raw.choices.entries()) {
        if (!c || !isText(c.text) || typeof c.correct !== 'boolean') {
          err(`choices[${ci}] must be { "text": "…", "correct": true | false }`)
          continue
        }
        choices.push({ id: String.fromCharCode(97 + ci), text: clean(c.text), correct: c.correct })
      }
      const texts = choices.map((c) => c.text.toLowerCase())
      if (new Set(texts).size !== texts.length) err('two choices have the same text')
      const correct = choices.filter((c) => c.correct).length
      if (correct === 0) err(`no correct choice — "${preview(prompt)}"`)
      if (raw.expectedCount !== undefined && raw.expectedCount !== correct)
        err(`"expectedCount" is ${JSON.stringify(raw.expectedCount)}, but ${correct} choice(s) are marked correct`)
      q = { id: stableId('q_', [prompt, ...choices.map((c) => c.text).sort()]), kind: 'multi', number, prompt, expectedCount: correct, choices }
    } else if (raw.kind === 'match' || raw.kind === 'order') {
      const ordered = raw.kind === 'order'
      let pairs
      if (ordered) {
        if (!Array.isArray(raw.items) || raw.items.length < 2 || !raw.items.every(isText)) {
          err('"items" must be an array of at least 2 non-empty strings, in the correct order')
          continue
        }
        pairs = raw.items.map((t, i) => ({ left: placeLabel(i + 1), right: clean(t) }))
      } else {
        if (!Array.isArray(raw.pairs) || raw.pairs.length < 2 || !raw.pairs.every((p) => p && isText(p.left) && isText(p.right))) {
          err('"pairs" must be an array of at least 2 { "left": "…", "right": "…" }')
          continue
        }
        pairs = raw.pairs.map((p) => ({ left: clean(p.left), right: clean(p.right) }))
      }
      if (raw.distractors !== undefined && !(Array.isArray(raw.distractors) && raw.distractors.every(isText))) err('"distractors" must be an array of non-empty strings')
      const distractors = Array.isArray(raw.distractors) ? raw.distractors.filter(isText).map(clean) : []
      const lefts = pairs.map((p) => p.left.toLowerCase())
      if (new Set(lefts).size !== lefts.length) err('two pairs have the same left side')
      const rights = [...pairs.map((p) => p.right), ...distractors].map((r) => r.toLowerCase())
      const dup = [...new Set(rights.filter((r, i) => rights.indexOf(r) !== i))]
      if (dup.length) issues.note(where, `same right-hand text used more than once: ${dup.map((d) => `"${preview(d, 40)}"`).join(', ')} (grading compares text, so either copy is correct)`)
      q = {
        id: stableId('q_', [prompt, ...pairs.map((p) => p.left).sort()]),
        kind: 'match',
        number,
        prompt,
        ordered,
        pairs: pairs.map((p, i) => ({ id: `p${i + 1}`, left: p.left, right: p.right })),
        distractors,
      }
    } else {
      for (const k of ['before', 'after']) if (raw[k] !== undefined && typeof raw[k] !== 'string') err(`"${k}" must be a string`)
      const before = typeof raw.before === 'string' ? clean(raw.before) : ''
      const after = typeof raw.after === 'string' ? clean(raw.after) : ''
      if (!Array.isArray(raw.answers) || raw.answers.length === 0 || !raw.answers.every(isText)) {
        err('"answers" must be a non-empty array of non-empty strings')
        continue
      }
      if (raw.exact !== undefined && typeof raw.exact !== 'boolean') err('"exact" must be true or false')
      const answers = raw.answers.map(clean)
      q = { id: stableId('q_', [prompt, before, answers[0], after]), kind: 'gap', number, prompt, before, after, answers }
      if (raw.exact) q.exact = true
    }
    // extras
    if (raw.explanation !== undefined) {
      if (isText(raw.explanation)) q.explanation = clean(raw.explanation)
      else err('"explanation" must be a non-empty string')
    }
    if (raw.confidence !== undefined) {
      if (CONFIDENCE.includes(raw.confidence)) q.confidence = raw.confidence
      else err(`"confidence" must be one of ${CONFIDENCE.join(', ')}`)
    }
    if (raw.links !== undefined) {
      if (!Array.isArray(raw.links)) err('"links" must be an array of { "label", "href" }')
      else {
        const links = []
        for (const [li, l] of raw.links.entries()) {
          if (!l || !isText(l.label) || typeof l.href !== 'string' || !isHttpsUrl(l.href)) err(`links[${li}] must be { "label": "…", "href": "https://…" }`)
          else links.push({ label: clean(l.label), href: l.href.trim() })
        }
        if (links.length) q.links = links
      }
    }
    if (raw.badge !== undefined) {
      if (isText(raw.badge)) q.badge = clean(raw.badge)
      else err('"badge" must be a non-empty string')
    }
    if (issues.errors.length > errorsBefore) continue
    kinds[q.kind]++
    questions.push(q)
  }
  dedupeIds(questions, (msg, q) => issues.warn(`Q${q.number}`, msg))
  const out = { questions, kinds, issues }
  if (data.unverified === true) out.unverified = true
  if (isText(data.intro)) out.intro = data.intro.trim()
  return out
}

function isHttpsUrl(s) {
  try {
    const u = new URL(s.trim())
    return u.protocol === 'https:' && !!u.hostname
  } catch {
    return false
  }
}
