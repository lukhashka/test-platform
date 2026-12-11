// Tests for the style-based (Moodle question) Word template. Run: npx vitest run scripts
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { readDocx, parseDocument } from './lib/docx.mjs'
import { parseStyledTests, usesStyledTemplate, isGapRun, placeLabel } from './lib/parse-styled.mjs'
import { detectKind } from './lib/detect.mjs'

// ───────────────────────── synthetic documents ─────────────────────────

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// styleIds are deliberately meaningless ("a0", "s1", …): the parser must go by w:name.
const STYLES = [
  ['paragraph', 's1', 'ПитЗВибором'],
  ['paragraph', 's2', 'ПитПропущСлово', 's1'],
  ['paragraph', 's3', 'ПитНаВідповідність', 's1'],
  ['paragraph', 's4', 'НеправВідповідь'],
  ['paragraph', 's5', 'ПравВідповідь', 's4'],
  ['paragraph', 's6', 'Твердження'],
  ['paragraph', 's7', 'ВідповідьНаТвердж'],
  ['paragraph', 's8', 'Коментар для тесту'],
  ['paragraph', 's9', 'ПитЧислове', 's1'],
]
const stylesXml = `<?xml version="1.0"?><w:styles ${W}>${STYLES.map(
  ([type, id, name, basedOn]) =>
    `<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/>${basedOn ? `<w:basedOn w:val="${basedOn}"/>` : ''}</w:style>`,
).join('')}<w:style w:type="character" w:styleId="c1"><w:name w:val="Пропуск"/><w:rPr><w:b/><w:bdr w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFCC"/></w:rPr></w:style></w:styles>`
const ID = Object.fromEntries(STYLES.map(([, id, name]) => [name, id]))

const t = (s) => `<w:t xml:space="preserve">${esc(s)}</w:t>`
/** plain run */
const r = (s) => `<w:r>${t(s)}</w:r>`
/** gap run: «Пропуск» character style */
const g = (s) => `<w:r><w:rPr><w:rStyle w:val="c1"/></w:rPr>${t(s)}</w:r>`
/** «Пропуск» run whose box was removed by direct formatting (not part of the gap) */
const gOff = (s) =>
  `<w:r><w:rPr><w:rStyle w:val="c1"/><w:bdr w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:shd w:val="clear" w:color="auto" w:fill="auto"/></w:rPr>${t(s)}</w:r>`
const p = (style, ...runs) => `<w:p><w:pPr><w:pStyle w:val="${ID[style]}"/></w:pPr>${runs.map((x) => (x.startsWith('<w:r') ? x : r(x))).join('')}</w:p>`
const doc = (...blocks) => `<?xml version="1.0"?><w:document ${W}><w:body>${blocks.join('')}</w:body></w:document>`
const parse = (...blocks) => parseStyledTests(parseDocument(doc(...blocks), { stylesXml }))
const warnings = (res) => res.issues.warnings.map((i) => `${i.where}: ${i.message}`)
const errors = (res) => res.issues.errors.map((i) => `${i.where}: ${i.message}`)

describe('styled template: detection', () => {
  it('is recognised by style names and auto-detected as "tests"', () => {
    const xml = doc(p('ПитЗВибором', 'Оберіть дві правильні відповіді: Що?'), p('ПравВідповідь', 'А'), p('ПравВідповідь', 'Б'))
    expect(usesStyledTemplate(parseDocument(xml, { stylesXml }))).toBe(true)
    expect(detectKind(xml, { stylesXml }).kind).toBe('tests')
  })
  it('ignores the same style ids without the names', () => {
    expect(usesStyledTemplate(parseDocument(doc(p('ПитЗВибором', 'Що?'))))).toBe(false)
  })
})

describe('styled template: fill in the blank', () => {
  it('splits instruction, before, gap and after', () => {
    const res = parse(p('ПитПропущСлово', 'Вставте пропущений номер статті : Стаття ', g('26'), ' Міжнародного пакту.'))
    expect(errors(res)).toEqual([])
    expect(res.questions).toHaveLength(1)
    const q = res.questions[0]
    expect(q).toMatchObject({ kind: 'gap', number: 1, prompt: 'Вставте пропущений номер статті', before: 'Стаття ', after: ' Міжнародного пакту.', answers: ['26'] })
    expect(q.id).toMatch(/^q_[0-9a-f]{10}$/)
  })

  it('a «Пропуск» run with the box removed (bdr=none, shd=auto) is NOT part of the gap', () => {
    const res = parse(
      p('ПитПропущСлово', 'Вставте пропущене слово', gOff(': '), gOff('Рада '), g('Безпеки'), gOff(' ООН '), gOff('відповідає'), gOff(' за мир .')),
    )
    expect(errors(res)).toEqual([])
    expect(res.questions[0]).toMatchObject({ prompt: 'Вставте пропущене слово', before: 'Рада ', after: ' ООН відповідає за мир.', answers: ['Безпеки'] })
  })

  it('merges adjacent gap runs (incl. spaces) and moves edge punctuation back to the sentence', () => {
    const res = parse(p('ПитПропущСлово', 'Вставте пропущене слово: є ', g('Венеціанська'), r(' '), g('комісія.')))
    expect(res.questions[0]).toMatchObject({ before: 'є ', after: '.', answers: ['Венеціанська комісія'] })
  })

  it('without a "Вставте …:" lead-in uses the default instruction; collapses double spaces', () => {
    const res = parse(p('ПитПропущСлово', 'що  особа ', g("з'явиться"), ' на  засідання.'))
    expect(res.questions[0]).toMatchObject({ prompt: 'Вставте пропущене слово', before: 'що особа ', after: ' на засідання.', answers: ["з'явиться"] })
  })

  it('a stem in another question style that contains a gap is still a gap question', () => {
    const res = parse(p('ПитЗВибором', 'Вставте пропущений номер статті: статтею ', g('7'), ' Пакту.'))
    expect(res.questions[0]).toMatchObject({ kind: 'gap', answers: ['7'] })
  })

  it('zero or two gaps are errors', () => {
    expect(errors(parse(p('ПитПропущСлово', 'Вставте пропущене слово: немає пропуску')))).toEqual([expect.stringMatching(/exactly one .* found 0/)])
    expect(errors(parse(p('ПитПропущСлово', 'Вставте: ', g('а'), ' і ', g('б'))))).toEqual([expect.stringMatching(/found 2/)])
  })
})

describe('styled template: multiple choice', () => {
  it('reads the count from "Оберіть три правильні відповіді:" and strips it from the prompt', () => {
    const res = parse(
      p('ПитЗВибором', ''), // empty stems between questions are ignored
      p('ПитЗВибором', 'Оберіть три правильні відповіді: Які із перелічених прав гарантовані?'),
      p('НеправВідповідь', 'Право на працю'),
      p('ПравВідповідь', 'Право на життя'),
      p('ПравВідповідь', 'Право на шлюб;'),
      p('ПравВідповідь', 'Право на свободу думки.'),
      p('Коментар для тесту', ''),
    )
    expect(errors(res)).toEqual([])
    const q = res.questions[0]
    expect(q).toMatchObject({ kind: 'multi', number: 1, prompt: 'Які із перелічених прав гарантовані?', expectedCount: 3 })
    expect(q.choices).toEqual([
      { id: 'a', text: 'Право на працю', correct: false },
      { id: 'b', text: 'Право на життя', correct: true },
      { id: 'c', text: 'Право на шлюб', correct: true },
      { id: 'd', text: 'Право на свободу думки', correct: true },
    ])
  })

  it('count mismatch is an error; questions are numbered in document order', () => {
    const res = parse(
      p('ПитПропущСлово', 'Вставте: x ', g('y')),
      p('ПитЗВибором', 'Оберіть дві правильні відповіді: Що є:'),
      p('ПравВідповідь', 'А'),
      p('НеправВідповідь', 'Б'),
    )
    expect(res.questions.map((q) => [q.number, q.kind])).toEqual([
      [1, 'gap'],
      [2, 'multi'],
    ])
    expect(res.questions[1].prompt).toBe('Що є')
    expect(errors(res)).toEqual([expect.stringMatching(/^Q2: .*asks for 2 .* 1 option/)])
  })

  it('unsupported question styles are errors', () => {
    expect(errors(parse(p('ПитЧислове', 'Скільки?')))).toEqual([expect.stringMatching(/unsupported question style "ПитЧислове"/)])
  })
})

describe('styled template: matching and sequence', () => {
  it('pairs, a distractor after an empty Твердження, an unmatched left item (dropped + warning)', () => {
    const res = parse(
      p('ПитНаВідповідність', 'Встановіть відповідність :'),
      p('Твердження', 'Загальна декларація'),
      p('ВідповідьНаТвердж', '1948 р.'),
      p('Твердження', 'Пакт'),
      p('ВідповідьНаТвердж', '1966 р.'),
      p('Твердження', 'Ще один пакт'),
      p('ВідповідьНаТвердж', '1966 р.'), // duplicate right text: allowed
      p('ВідповідьНаТвердж', ''), // empty answer: ignored
      p('Твердження', ''),
      p('ВідповідьНаТвердж', '1951 р.'),
      p('Твердження', 'Секретаріат'),
      p('ПитНаВідповідність', ''),
    )
    expect(errors(res)).toEqual([])
    expect(warnings(res)).toEqual([expect.stringMatching(/^Q1: .*"Секретаріат" has no .* dropped/)])
    expect(res.questions[0]).toMatchObject({
      kind: 'match',
      prompt: 'Встановіть відповідність:',
      ordered: false,
      pairs: [
        { id: 'p1', left: 'Загальна декларація', right: '1948 р.' },
        { id: 'p2', left: 'Пакт', right: '1966 р.' },
        { id: 'p3', left: 'Ще один пакт', right: '1966 р.' },
      ],
      distractors: ['1951 р.'],
    })
  })

  it('sequence: positions on the right become place labels, events are sorted by position', () => {
    const res = parse(
      p('ПитНаВідповідність', 'Встановіть послідовність подій:'),
      p('Твердження', 'ООН'),
      p('ВідповідьНаТвердж', '2'),
      p('Твердження', 'Ліга націй'),
      p('ВідповідьНаТвердж', '1'),
      p('Твердження', 'ОБСЄ'),
      p('ВідповідьНаТвердж', '3'),
    )
    expect(errors(res)).toEqual([])
    expect(res.questions[0]).toMatchObject({
      ordered: true,
      pairs: [
        { id: 'p1', left: placeLabel(1), right: 'Ліга націй' },
        { id: 'p2', left: placeLabel(2), right: 'ООН' },
        { id: 'p3', left: placeLabel(3), right: 'ОБСЄ' },
      ],
      distractors: [],
    })
    expect(placeLabel(1)).toBe('Перше місце')
  })

  it('sequence with non-numeric or gapped positions is an error', () => {
    const seq = (...rights) =>
      parse(p('ПитНаВідповідність', 'Встановіть послідовність:'), ...rights.flatMap((x, i) => [p('Твердження', `Подія ${i}`), p('ВідповідьНаТвердж', x)]))
    expect(errors(seq('1', 'потім'))).toEqual([expect.stringMatching(/must be positions/)])
    expect(errors(seq('1', '3'))).toEqual([expect.stringMatching(/expected 1\.\.2/)])
  })
})

describe('isGapRun', () => {
  it.each([
    [{ charStyle: 'Пропуск', border: 'single', fill: 'FFFFCC' }, true],
    [{ charStyle: 'Пропуск', border: 'none', fill: 'AUTO' }, false],
    [{ charStyle: 'Інший', border: 'single', fill: 'FFFFCC' }, false],
    [{ charStyle: null, border: null, fill: null }, false],
  ])('%o → %s', (run, want) => expect(isGapRun(run)).toBe(want))
})

// ───────────────────────── the real documents ─────────────────────────

const SRC = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'sources', 'mzpl')
const real = (name) => {
  const { documentXml, stylesXml } = readDocx(fs.readFileSync(path.join(SRC, name)))
  return parseStyledTests(parseDocument(documentXml, { stylesXml }))
}

describe('sources/mzpl/tests-level-2.docx', () => {
  const res = real('tests-level-2.docx')
  const gaps = res.questions.filter((q) => q.kind === 'gap')
  it('has 21 gap + 9 multiple-choice questions, no errors or warnings', () => {
    expect(errors(res)).toEqual([])
    expect(warnings(res)).toEqual([])
    expect(res.kinds).toEqual({ multi: 9, match: 0, gap: 21 })
    expect(res.questions.map((q) => q.number)).toEqual(res.questions.map((_, i) => i + 1))
  })
  it('handles the whole-sentence «Пропуск» quirk', () => {
    const sentence = (q) => `${q.before}⟦${q.answers[0]}⟧${q.after}`
    const all = gaps.map(sentence)
    expect(all).toContain('Рада ⟦Безпеки⟧ ООН відповідає за підтримання миру та безпеки у відносинах між країнами-членами організації.')
    expect(all.some((s) => s.endsWith('учасники переговорів та конференцій- це ⟦консенсус⟧.'))).toBe(true)
    expect(gaps.map((q) => q.answers[0])).toEqual(
      expect.arrayContaining(['Венеціанська', 'ОБСЄ', 'Європейський', 'Екстрадиція', 'пілотне', 'ООН', "з'явиться"]),
    )
    for (const q of gaps) expect(q.prompt).toMatch(/^Вставте пропущен(е слово|ий номер статті)$/)
  })
  it('every multiple-choice question asks for 3 answers', () => {
    for (const q of res.questions.filter((x) => x.kind === 'multi')) {
      expect(q.expectedCount).toBe(3)
      expect(q.prompt).not.toMatch(/^Оберіть/)
    }
  })
})

describe('sources/mzpl/tests-level-3.docx', () => {
  const res = real('tests-level-3.docx')
  it('has 15 matching tasks (2 sequences); only the unmatched left items are warned about', () => {
    expect(errors(res)).toEqual([])
    expect(res.kinds).toEqual({ multi: 0, match: 15, gap: 0 })
    expect(res.questions.filter((q) => q.ordered).map((q) => q.number)).toEqual([1, 12])
    expect(warnings(res).map((w) => /"([^"]+)" has no/.exec(w)?.[1])).toEqual([
      'Секретаріат',
      'Право на свободу та особисту недоторканність',
      'МОП',
      'Застереження міжнародного договору',
      'Головні органи ОБСЄ',
    ])
    expect(res.questions[0].pairs.map((p) => p.right)).toEqual(['Ліга націй', 'ООН', 'Рада Європи', 'ОБСЄ'])
  })
})
