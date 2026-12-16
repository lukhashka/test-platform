// Tests for "bold key" test documents (correct option in bold). Run: npx vitest run scripts
import { describe, it, expect } from 'vitest'
import { parseDocument } from './lib/docx.mjs'
import { parseBoldTests, usesBoldKey } from './lib/parse-bold.mjs'
import { detectKind } from './lib/detect.mjs'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const t = (s) => `<w:t xml:space="preserve">${esc(s)}</w:t>`
const r = (s) => `<w:r>${t(s)}</w:r>`
const b = (s) => `<w:r><w:rPr><w:b/></w:rPr>${t(s)}</w:r>`
/** numbered paragraph (numId, level) or plain when numId is null */
const p = (runs, numId = null, ilvl = 0) =>
  `<w:p>${numId ? `<w:pPr><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>` : ''}${runs}</w:p>`
const doc = (...paras) => `<?xml version="1.0"?><w:document ${W}><w:body>${paras.join('')}</w:body></w:document>`

// Mirrors the real file's irregular numbering: options at level 1, unnumbered, or in a separate list.
const XML = doc(
  p(r('Який інструмент забезпечує колективне редагування?'), 1, 0),
  p(r('Google Drive'), 1, 1),
  p(b('Google Docs') + r(' '), 1, 1),
  p(r('Google Meet'), 1, 1),
  p(r('Який тип бірж забезпечує відсутність посередників?'), 10, 0),
  p(r('CEX')),
  p(b('DEX')),
  p(r('OTC')),
  p(r('Яка основна функція хешування у блокчейні?'), 10, 0),
  p(r('Визначення юрисдикції'), 11, 0),
  p(b('Забезпечення цілісності даних '), 11, 0),
  p(r('Доступ до ключа'), 11, 0),
)

describe('bold-key documents', () => {
  const blocks = parseDocument(XML)

  it('is recognised (and auto-detected as multi)', () => {
    expect(usesBoldKey(blocks)).toBe(true)
    expect(detectKind(XML).kind).toBe('multi')
  })

  it('reads questions and the bold option as correct, whatever the numbering', () => {
    const { questions } = parseBoldTests(blocks)
    expect(questions.map((q) => q.number)).toEqual([1, 2, 3])
    expect(questions.map((q) => q.choices.length)).toEqual([3, 3, 3])
    expect(questions.map((q) => q.choices.filter((c) => c.correct).map((c) => c.text))).toEqual([
      ['Google Docs'],
      ['DEX'],
      ['Забезпечення цілісності даних'],
    ])
    expect(questions.every((q) => q.kind === 'multi' && q.expectedCount === 1)).toBe(true)
  })

  it('reports a question with no bold option', () => {
    const bad = doc(
      p(r('Перше питання?')), p(r('a')), p(b('b')),
      p(r('Друге питання?')), p(r('c')), p(b('d')),
      p(r('Третє питання?')), p(r('e')), p(r('f')),
    )
    const issues = { list: [], error(w, m) { this.list.push(['error', w, m]) }, warn() {}, note() {} }
    parseBoldTests(parseDocument(bad), { issues })
    expect(issues.list).toEqual([['error', 'Q3', expect.stringContaining('no bold')]])
  })

  it('does not claim documents with tables', () => {
    const withTable = XML.replace('</w:body>', '<w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl></w:body>')
    expect(usesBoldKey(parseDocument(withTable))).toBe(false)
  })
})
