// Guess what kind of content a .docx holds when the manifest does not say.

import { parseDocument, cleanText } from './docx.mjs'
import { isOption } from './parse-tests.mjs'
import { usesStyledTemplate, countStyledStems } from './parse-styled.mjs'
import { usesBoldKey } from './parse-bold.mjs'

export const KINDS = ['multi', 'match', 'tests', 'glossary']

/**
 * @param {string} documentXml
 * @returns {{ kind: string|null, reason: string, stats: { tables: number, options: number, terms: number } }}
 */
export function detectKind(documentXml, opts = {}) {
  const blocks = parseDocument(documentXml, opts)
  if (usesStyledTemplate(blocks)) {
    const n = countStyledStems(blocks)
    return { kind: 'tests', reason: `${n} question paragraphs in the styled template (ПитЗВибором / ПитПропущСлово / ПитНаВідповідність)`, stats: { tables: 0, options: 0, terms: 0 } }
  }
  if (usesBoldKey(blocks)) {
    return { kind: 'multi', reason: 'questions ending with "?" followed by options, the correct ones in bold', stats: { tables: 0, options: 0, terms: 0 } }
  }
  let tables = 0
  let options = 0
  let terms = 0
  for (const b of blocks) {
    if (b.type === 'tbl') {
      tables++
      continue
    }
    if (!cleanText(b.text)) continue
    if (isOption(b)) options++
    const first = b.runs.find((r) => r.text.trim())
    const restHasPlain = b.runs.some((r) => !r.bold && /[\p{L}]{3,}/u.test(r.text))
    if (b.numbered && first?.bold && restHasPlain) terms++
  }
  const stats = { tables, options, terms }
  if (options >= 2 && tables >= 1) return { kind: 'tests', reason: `${options} coloured/bulleted options and ${tables} tables`, stats }
  if (options >= 2) return { kind: 'multi', reason: `${options} coloured/bulleted option paragraphs`, stats }
  if (tables >= 1) return { kind: 'match', reason: `${tables} tables`, stats }
  if (terms >= 3) return { kind: 'glossary', reason: `${terms} numbered paragraphs starting with a bold term`, stats }
  return { kind: null, reason: 'no coloured options, no tables, no numbered bold terms', stats }
}
