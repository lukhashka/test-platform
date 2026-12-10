// Parser for glossary documents ("Визначення ключових термінів").
//
//   Section heading: a non-numbered paragraph whose text is entirely bold and
//                    also italic and/or underlined.
//   Term:            a paragraph (normally a numbered list item) that starts
//                    with bold text = the term, then a separator
//                    ("–", "-", "—", "– це", "- це", "є"), then the definition.
//   Key phrases:     underlined runs inside the definition.

import { parseDocument, cleanText } from './docx.mjs'
import { Issues, stableId, dedupeIds, preview } from './util.mjs'

const DASH = '[–—-]'
// separator at the start of the definition: "– це ", "- ", " є ", "це ", "– є "
const LEADING_SEP_RE = new RegExp(`^\\s*(?:${DASH}+\\s*)?(?:(?:це|є)(?=[\\s,:]|$))?[\\s:]*`, 'u')
const HAS_SEP_RE = new RegExp(`^\\s*(?:${DASH}|це(?=\\s)|є(?=\\s))`, 'u')
// separator glued to the end of the bold term: "Унітарне підприємство – "
const TRAILING_SEP_RE = new RegExp(`\\s*(?:${DASH}+\\s*(?:це)?|:)\\s*$`, 'u')
const LITERAL_NUM_RE = /^\s*\d{1,3}\s*[.)]\s+/u

const hasContent = (s) => /[\p{L}\p{N}]/u.test(s)

/**
 * Split runs into [termRuns, definitionRuns]. The term is the leading bold
 * text; a short non-bold piece without spaces between two bold pieces
 * (e.g. the hyphen in "Адміністративно" + "-" + "господарські санкції")
 * still belongs to the term.
 */
function splitTerm(runs) {
  let end = 0 // exclusive index of the last term run
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i]
    if (r.bold) {
      end = i + 1
      continue
    }
    if (!r.text.trim()) continue // whitespace: undecided, look further
    const glue = !/\s/.test(r.text) && !/[\p{L}\p{N}]/u.test(r.text) && runs[i + 1]?.bold
    if (glue) continue
    break
  }
  return [runs.slice(0, end), runs.slice(end)]
}

/** Underlined stretches of the definition, merged across adjacent runs. */
function underlinedPhrases(runs) {
  const out = []
  let buf = null
  for (const r of runs) {
    if (r.underline) buf = (buf ?? '') + r.text
    else {
      if (buf !== null) out.push(buf)
      buf = null
    }
  }
  if (buf !== null) out.push(buf)
  return out
}

function tidyPhrase(s) {
  return cleanText(s)
    .replace(/^[\s,;:–—-]+/u, '')
    .replace(/[\s,;:]+$/u, '')
    .replace(/(\p{L}{4,})\.$/u, '$1') // trailing full stop, not after an abbreviation
    .trim()
}

function tidyDefinition(s) {
  return cleanText(s).replace(LEADING_SEP_RE, '').replace(/[\s;]+$/u, '').trim()
}

function isHeading(p) {
  const runs = p.runs.filter((r) => r.text.trim())
  if (!runs.length || p.numbered) return false
  return runs.every((r) => r.bold) && runs.every((r) => r.italic || r.underline)
}

/**
 * Parse a glossary document.
 * @param {string} documentXml
 * @param {{ stylesXml?: string|null, issues?: Issues }} [opts]
 * @returns {{ sections: string[], terms: import('../../src/types').Term[], issues: Issues }}
 */
export function parseGlossary(documentXml, opts = {}) {
  const issues = opts.issues ?? new Issues()
  const blocks = parseDocument(documentXml, opts)
  const sections = []
  const terms = []
  let section = null
  let ignored = []
  let n = 0

  for (const b of blocks) {
    if (b.type === 'tbl') {
      issues.warn(`block ${b.index}`, 'table in a glossary document — ignored')
      continue
    }
    const text = cleanText(b.text)
    if (!text) continue
    const where = `P${b.index}`

    if (isHeading(b)) {
      section = text.replace(/[\s:]+$/u, '')
      if (sections.includes(section)) issues.warn(where, `section "${section}" appears twice; terms are merged into it`)
      else sections.push(section)
      continue
    }

    const [termRuns, defRuns] = splitTerm(b.runs)
    let term = cleanText(termRuns.map((r) => r.text).join(''))
      .replace(LITERAL_NUM_RE, '')
    const glued = TRAILING_SEP_RE.test(term)
    term = term.replace(TRAILING_SEP_RE, '').trim()
    const defRaw = defRuns.map((r) => r.text).join('')

    if (!term || !hasContent(term)) {
      if (b.numbered) issues.error(where, `numbered paragraph without a bold term: "${preview(text)}"`)
      else ignored.push(text)
      continue
    }
    if (!hasContent(defRaw)) {
      // a fully bold, non-numbered line that is not italic/underlined: a title, not a term
      if (!b.numbered) ignored.push(text)
      else issues.error(where, `term "${term}" has no definition`)
      continue
    }
    if (!b.numbered) issues.warn(where, `term "${term}" is not a numbered list item — imported anyway`)
    if (!glued && !HAS_SEP_RE.test(defRaw))
      issues.warn(where, `no separator ("–", "- це", "є") between "${term}" and its definition`)

    const definition = tidyDefinition(defRaw)
    if (!definition) {
      issues.error(where, `term "${term}" has an empty definition`)
      continue
    }

    const keyPhrases = []
    for (const raw of underlinedPhrases(defRuns)) {
      const ph = tidyPhrase(raw)
      if (!ph || !hasContent(ph) || keyPhrases.includes(ph)) continue
      if (!definition.includes(ph)) {
        issues.warn(where, `key phrase "${preview(ph, 40)}" is not a substring of the cleaned definition — dropped`)
        continue
      }
      keyPhrases.push(ph)
    }
    if (termRuns.some((r) => r.underline && r.text.trim()))
      issues.note(where, `underlined words inside the term "${preview(term, 50)}" are not key phrases (only the definition's are)`)

    if (section === null) {
      section = 'Загальні терміни'
      sections.push(section)
      issues.warn(where, `term "${term}" appears before any section heading; put into "${section}"`)
    }
    n++
    const t = { id: stableId('t_', [term, section]), term, definition, section }
    if (keyPhrases.length) t.keyPhrases = keyPhrases
    terms.push(t)
  }

  if (ignored.length) issues.note('doc', `ignored non-term paragraph(s): ${ignored.map((s) => `"${preview(s, 40)}"`).join(', ')}`)
  for (const s of sections) if (!terms.some((t) => t.section === s)) issues.warn('doc', `section "${s}" has no terms`)
  const dupTerms = terms.map((t) => t.term.toLowerCase()).filter((t, i, a) => a.indexOf(t) !== i)
  for (const d of new Set(dupTerms)) issues.warn('doc', `term "${d}" is defined more than once (in different sections)`)
  dedupeIds(terms, (msg, t) => issues.warn(`term "${t.term}"`, msg))
  return { sections, terms, issues, count: n }
}
