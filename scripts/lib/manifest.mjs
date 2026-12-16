// sources/manifest.json — the list of documents to import.
//
// {
//   "subjects": [
//     {
//       "id": "hospodarske-pravo",            // internal id; files live in sources/<id>/
//       "slug": "hospodarske-pravo",          // optional: URL segment (/hospodarske-pravo); default = id
//       "title": "Господарське право",
//       "emoji": "⚖️",
//       "files": [
//         {
//           "file": "tests-level-2.docx",     // relative to sources/<subject id>/
//           "id": "hp-level-2",               // output id → set.hp-level-2.json (progress is keyed by it: never change)
//           "slug": "testy-2-riven",          // optional: URL segment (/hospodarske-pravo/testy-2-riven); default = id
//           "kind": "multi",                  // multi | match | tests | glossary; omit = auto-detect
//           "title": "Тести · ІІ рівень",
//           "level": 2,                       // optional, tests only
//           "date": "2024-11-11",             // optional, tests only (else taken from the file name)
//           "expect": 24,                     // optional: exact number of questions/terms
//           "overrides": [                    // optional, rare: documented fix of a source inconsistency
//             { "number": 5, "expectedCount": 3, "reason": "hint says дві, but 3 options are green" }
//           ]                                 // ("prompt": "text piece" disambiguates duplicate numbers)
//         },
//         {
//           "file": "blockchain-guide.md",    // a .md file is an instruction page (kind "guide", by extension)
//           "id": "tsyfr-blockchain-guide",   // → guide.tsyfr-blockchain-guide.json
//           "slug": "instruktsiia-blokchein",
//           "title": "Як шукати в блокчейні: інструкція",
//           "summary": "One line for the cards", // optional, guides only
//           "practice": ["tsyfr-level-3"]     // optional, guides only: test set ids it trains for
//         },
//         {
//           "file": "tests-level-3.json",     // a .json file is a hand-written test set (kind "set", by
//           "id": "tsyfr-level-3",            // extension; format in scripts/lib/parse-json.mjs)
//           "title": "Тести · ІІІ рівень"
//         }
//       ]
//     }
//   ]
// }
// Keys starting with "$" or "_" are comments and are ignored.

import { KINDS } from './detect.mjs'

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SUBJECT_KEYS = ['id', 'slug', 'title', 'emoji', 'files']
const FILE_KEYS = ['file', 'id', 'slug', 'kind', 'title', 'level', 'date', 'expect', 'overrides', 'answerKey', 'summary', 'practice']

/** Kind of a manifest file entry whose `file` is Markdown: an instruction page (src/types.ts Guide). */
export const GUIDE_KIND = 'guide'

/** True for a guide entry (a .md file; its kind is "guide" by extension). */
export const isGuideFile = (f) => typeof f?.file === 'string' && /\.md$/i.test(f.file)

/** Kind of a manifest file entry whose `file` is JSON: a hand-written test set (scripts/lib/parse-json.mjs). */
export const JSON_SET_KIND = 'set'

/** True for a hand-written test set entry (a .json file; kind "set" by extension). */
export const isJsonSetFile = (f) => typeof f?.file === 'string' && /\.json$/i.test(f.file)
const OVERRIDE_KEYS = ['number', 'prompt', 'expectedCount', 'reason']

const isComment = (k) => k.startsWith('$') || k.startsWith('_')

/**
 * First URL segments the site uses for its own pages (src/lib/routes.ts), so a
 * subject slug must not take them. src/lib/routes.test.ts keeps the two in sync.
 */
export const RESERVED_SUBJECT_SLUGS = ['predmety', 'povtorennia', 'statystyka', 'profil', 'vkhid', 'rezultat', 'svii-test', 'assets', 'index', '404']

/** URL segment of a subject / set / glossary: its "slug", else its id. */
export const slugOf = (entry) => (typeof entry?.slug === 'string' ? entry.slug : entry?.id)

const SLUG_HINT = 'lowercase Latin, digits and "-", Ukrainian transliterated by the KMU-2010 table'

/**
 * Validate a parsed manifest. Returns a list of { level, where, message }.
 * @param {any} m
 * @param {{ exists?: (relPath: string) => boolean }} [opts]  relPath is relative to sources/
 */
export function validateManifest(m, opts = {}) {
  const out = []
  const err = (where, message) => out.push({ level: 'error', where, message })
  const warn = (where, message) => out.push({ level: 'warning', where, message })
  if (!m || typeof m !== 'object' || !Array.isArray(m.subjects)) {
    err('manifest', 'must be an object with a "subjects" array')
    return out
  }
  const subjectIds = new Set()
  const subjectSlugs = new Set()
  const outIds = new Set()
  for (const [si, s] of m.subjects.entries()) {
    const sw = `subjects[${si}]${s?.id ? ` (${s.id})` : ''}`
    if (!s || typeof s !== 'object') {
      err(sw, 'must be an object')
      continue
    }
    for (const k of Object.keys(s)) if (!SUBJECT_KEYS.includes(k) && !isComment(k)) warn(sw, `unknown key "${k}" (typo?) — allowed: ${SUBJECT_KEYS.join(', ')}`)
    if (typeof s.id !== 'string' || !SLUG_RE.test(s.id)) err(sw, '"id" must be a lowercase slug like "hospodarske-pravo"')
    else if (subjectIds.has(s.id)) err(sw, `duplicate subject id "${s.id}"`)
    else subjectIds.add(s.id)
    if (s.slug !== undefined && (typeof s.slug !== 'string' || !SLUG_RE.test(s.slug)))
      err(sw, `"slug" must be a URL slug like "hospodarske-pravo" (${SLUG_HINT})`)
    else if (typeof slugOf(s) === 'string' && SLUG_RE.test(slugOf(s))) {
      if (RESERVED_SUBJECT_SLUGS.includes(slugOf(s))) err(sw, `subject slug "${slugOf(s)}" is taken by a page of the site — pick another`)
      else if (subjectSlugs.has(slugOf(s))) err(sw, `duplicate subject slug "${slugOf(s)}"`)
      else subjectSlugs.add(slugOf(s))
    }
    if (typeof s.title !== 'string' || !s.title.trim()) err(sw, '"title" is required')
    if (s.emoji !== undefined && typeof s.emoji !== 'string') err(sw, '"emoji" must be a string')
    if (!Array.isArray(s.files)) {
      err(sw, '"files" must be an array (may be empty)')
      continue
    }
    const itemSlugs = new Set() // sets, glossaries and guides of one subject share /<subject>/<slug>
    for (const [fi, f] of s.files.entries()) {
      const fw = `${sw}.files[${fi}]${f?.file ? ` (${f.file})` : ''}`
      if (!f || typeof f !== 'object') {
        err(fw, 'must be an object')
        continue
      }
      for (const k of Object.keys(f)) if (!FILE_KEYS.includes(k) && !isComment(k)) warn(fw, `unknown key "${k}" (typo?) — allowed: ${FILE_KEYS.join(', ')}`)
      const guide = isGuideFile(f)
      const jsonSet = isJsonSetFile(f)
      if (typeof f.file !== 'string' || !/\.(?:docx|md|json)$/i.test(f.file))
        err(fw, '"file" must be a .docx file name (or .md for a guide page, .json for a hand-written test set)')
      else if (opts.exists && typeof s.id === 'string' && !opts.exists(`${s.id}/${f.file}`))
        err(fw, `file not found: sources/${s.id}/${f.file}`)
      if (typeof f.id !== 'string' || !SLUG_RE.test(f.id)) err(fw, '"id" must be a lowercase slug like "hp-level-4"')
      else if (outIds.has(f.id)) err(fw, `duplicate output id "${f.id}"`)
      else outIds.add(f.id)
      if (f.slug !== undefined && (typeof f.slug !== 'string' || !SLUG_RE.test(f.slug)))
        err(fw, `"slug" must be a URL slug like "testy-4-riven" (${SLUG_HINT})`)
      else if (typeof slugOf(f) === 'string' && SLUG_RE.test(slugOf(f))) {
        if (itemSlugs.has(slugOf(f))) err(fw, `duplicate slug "${slugOf(f)}" in this subject (sets, glossaries and guides share the URL space)`)
        else itemSlugs.add(slugOf(f))
      }
      if (guide) {
        if (f.kind !== undefined && f.kind !== GUIDE_KIND) err(fw, `a .md file is a guide page: "kind" must be "${GUIDE_KIND}" or omitted`)
        for (const k of ['level', 'date', 'expect', 'overrides', 'answerKey']) if (f[k] !== undefined) warn(fw, `"${k}" is ignored for guides`)
      } else if (jsonSet) {
        if (f.kind !== undefined && f.kind !== JSON_SET_KIND) err(fw, `a .json file is a hand-written test set: "kind" must be "${JSON_SET_KIND}" or omitted`)
        for (const k of ['overrides', 'answerKey']) if (f[k] !== undefined) warn(fw, `"${k}" is ignored for hand-written (.json) sets`)
      } else if (f.kind === GUIDE_KIND) err(fw, `"kind": "${GUIDE_KIND}" needs a .md file`)
      else if (f.kind === JSON_SET_KIND) err(fw, `"kind": "${JSON_SET_KIND}" needs a .json file`)
      else if (f.kind !== undefined && !KINDS.includes(f.kind)) err(fw, `"kind" must be one of ${KINDS.join(', ')} (or omitted to auto-detect)`)
      if (f.summary !== undefined && (typeof f.summary !== 'string' || !f.summary.trim())) err(fw, '"summary" must be a non-empty string')
      if (f.practice !== undefined && !(Array.isArray(f.practice) && f.practice.every((x) => typeof x === 'string' && SLUG_RE.test(x))))
        err(fw, '"practice" must be an array of test set ids')
      if (!guide && (f.summary !== undefined || f.practice !== undefined)) warn(fw, '"summary"/"practice" are only used for guides (.md files)')
      if (typeof f.title !== 'string' || !f.title.trim()) err(fw, '"title" is required')
      if (f.level !== undefined && !(Number.isInteger(f.level) && f.level > 0)) err(fw, '"level" must be a positive integer')
      if (f.date !== undefined && !(typeof f.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && !isNaN(Date.parse(f.date))))
        err(fw, '"date" must be an ISO date "YYYY-MM-DD"')
      if (f.expect !== undefined && !(Number.isInteger(f.expect) && f.expect >= 0)) err(fw, '"expect" must be a non-negative integer')
      if (f.kind === 'glossary' && (f.level !== undefined || f.date !== undefined)) warn(fw, '"level"/"date" are ignored for glossaries')
      if (f.answerKey !== undefined && !(typeof f.answerKey === 'string' && /\.json$/i.test(f.answerKey))) err(fw, '"answerKey" must be a .json file name next to the document')
      if (f.overrides !== undefined) {
        if (!Array.isArray(f.overrides)) err(fw, '"overrides" must be an array')
        else
          for (const [oi, o] of f.overrides.entries()) {
            const ow = `${fw}.overrides[${oi}]`
            if (!o || typeof o !== 'object') {
              err(ow, 'must be an object')
              continue
            }
            for (const k of Object.keys(o)) if (!OVERRIDE_KEYS.includes(k) && !isComment(k)) err(ow, `unknown key "${k}" — allowed: ${OVERRIDE_KEYS.join(', ')}`)
            if (!Number.isInteger(o.number)) err(ow, '"number" (question number as printed) is required')
            if (o.prompt !== undefined && typeof o.prompt !== 'string') err(ow, '"prompt" must be a string (a piece of the question text)')
            if (o.expectedCount === undefined) err(ow, '"expectedCount" is required (it is the only thing an override can change)')
            else if (!(Number.isInteger(o.expectedCount) && o.expectedCount > 0)) err(ow, '"expectedCount" must be a positive integer')
            if (typeof o.reason !== 'string' || o.reason.trim().length < 5) err(ow, '"reason" is required: explain why the document is overridden')
          }
        if (f.kind === 'glossary') warn(fw, '"overrides" are ignored for glossaries')
      }
    }
  }
  return out
}

/** Pull an ISO date out of a file name: "...2024-11-11..." or "...11.11.2024..." */
export function dateFromFileName(name) {
  let m = /(\d{4})[-_.](\d{2})[-_.](\d{2})/.exec(name)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = /(\d{2})[-_.](\d{2})[-_.](\d{4})/.exec(name)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  return undefined
}
