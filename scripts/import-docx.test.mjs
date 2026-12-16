// Tests for the .docx importer. Run: npx vitest run scripts
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { readDocx } from './lib/docx.mjs'
import { parseTests, parseHint, stripHint } from './lib/parse-tests.mjs'
import { parseGlossary } from './lib/parse-glossary.mjs'
import { detectKind } from './lib/detect.mjs'
import { validateManifest, dateFromFileName } from './lib/manifest.mjs'
import { buildContent, toJson } from './lib/build.mjs'
import { classifyColor } from './lib/util.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'sources', 'hospodarske-pravo')
const GENERATED = path.join(ROOT, 'src', 'content', 'generated')
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources', 'manifest.json'), 'utf8'))
const entry = (id) => manifest.subjects.flatMap((s) => s.files).find((f) => f.id === id)

const load = (name) => readDocx(fs.readFileSync(path.join(SRC, name)))
const L2 = load('tests-level-2.docx')
const L3 = load('tests-level-3.docx')
const TERMS = load('terms-2025.docx')

const parseL2 = () => parseTests(L2.documentXml, { stylesXml: L2.stylesXml, overrides: entry('hp-level-2').overrides })
const parseL3 = () => parseTests(L3.documentXml, { stylesXml: L3.stylesXml })
const parseTerms = () => parseGlossary(TERMS.documentXml, { stylesXml: TERMS.stylesXml })

const correctTexts = (q) => q.choices.filter((c) => c.correct).map((c) => c.text)

// ───────────────────────── level 2: multiple answers ─────────────────────────

describe('tests-level-2.docx (multi)', () => {
  const { questions, issues } = parseL2()

  it('has 24 multiple-answer questions, numbered as printed (22 appears twice)', () => {
    expect(questions).toHaveLength(24)
    expect(questions.every((q) => q.kind === 'multi')).toBe(true)
    expect(questions.map((q) => q.number)).toEqual([...Array.from({ length: 22 }, (_, i) => i + 1), 22, 23])
  })

  it('every question has expectedCount == number of correct choices, and ≥1 correct', () => {
    for (const q of questions) {
      const n = q.choices.filter((c) => c.correct).length
      expect(n, `Q${q.number}`).toBeGreaterThan(0)
      expect(q.expectedCount, `Q${q.number}`).toBe(n)
    }
  })

  it('parses with no errors; the only warnings are the Q5 override and the duplicate number 22', () => {
    expect(issues.errors).toEqual([])
    expect(issues.warnings.map((w) => w.where).sort()).toEqual(['Q22', 'Q5'])
  })

  it('without the manifest override, Q5 is reported as an answer-key error (hint "дві", 3 green)', () => {
    const raw = parseTests(L2.documentXml)
    expect(raw.issues.errors).toHaveLength(1)
    expect(raw.issues.errors[0].where).toBe('Q5')
    expect(raw.issues.errors[0].message).toMatch(/hint says 2 .* 3 option/)
  })

  it('Q1: prompt without hint, choices a..f, correct = the three green ones', () => {
    const q1 = questions[0]
    expect(q1.prompt).toBe(
      'Відповідно до ч. 1 ст. 3 Господарського кодексу України під господарською діяльністю слід розуміти діяльність у сфері суспільного виробництва, спрямовану на',
    )
    expect(q1.expectedCount).toBe(3)
    expect(q1.choices.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(correctTexts(q1)).toEqual(['Виготовлення та реалізацію продукції', 'Виконання робіт', 'Надання послуг'])
    expect(q1.choices[0]).toEqual({ id: 'a', text: 'Ліцензування певних видів діяльності', correct: false })
  })

  it('Q20: hint before "?" is removed cleanly', () => {
    const q = questions.find((x) => x.number === 20)
    expect(q.prompt.endsWith('процедур банкрутства?')).toBe(true)
    expect(correctTexts(q)).toEqual(['Розпорядження майном боржника', 'Санація боржника', 'Ліквідація банкрута'])
  })

  it('Q7: typographic quotes kept, bullet glyphs stripped', () => {
    const q = questions.find((x) => x.number === 7)
    expect(q.prompt).toBe('Джерелами господарського права НЕ є')
    expect(correctTexts(q)).toEqual([
      'Закон України “Про судовий збір”',
      'Наказ Міністерства юстиції України “Про затвердження Порядку вчинення нотаріальних дій нотаріусами України”',
    ])
    for (const qq of questions) for (const c of qq.choices) expect(c.text, `Q${qq.number}${c.id}`).not.toMatch(/^[•o○]\s/)
  })

  it('no prompt keeps the hint or a dangling colon', () => {
    for (const q of questions) {
      expect(q.prompt).not.toMatch(/правильн/)
      expect(q.prompt).not.toMatch(/[:\s]$/)
    }
  })
})

// ───────────────────────── level 3: matching ─────────────────────────

describe('tests-level-3.docx (match)', () => {
  const { questions, issues } = parseL3()

  it('has 10 matching tasks and no errors/warnings', () => {
    expect(questions).toHaveLength(10)
    expect(questions.every((q) => q.kind === 'match')).toBe(true)
    expect(questions.map((q) => q.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(issues.errors).toEqual([])
    expect(issues.warnings).toEqual([])
  })

  it('Q4 is an ordered sequence with 4 pairs and no distractors', () => {
    const q4 = questions[3]
    expect(q4.ordered).toBe(true)
    expect(q4.prompt).toMatch(/^Встановіть послідовність задоволення вимог кредиторів/)
    expect(q4.pairs.map((p) => p.left)).toEqual(['Перша черга', 'Друга черга', 'Третя черга', 'Четверта черга'])
    expect(q4.pairs.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(q4.pairs[3].right).toBe('всі інші вимоги')
    expect(q4.distractors).toEqual([])
    expect(questions.filter((q) => q.ordered)).toHaveLength(1)
  })

  it('pair counts and distractors per task', () => {
    expect(questions.map((q) => q.pairs.length)).toEqual([4, 4, 4, 4, 4, 4, 3, 4, 3, 4])
    expect(questions.map((q) => q.distractors.length)).toEqual([1, 1, 1, 0, 1, 1, 1, 1, 1, 1])
  })

  it('Q1: left side loses "– це", right side is the definition', () => {
    const q1 = questions[0]
    expect(q1.prompt).toBe('Встановіть відповідність між поняттями:')
    expect(q1.pairs[0].left).toBe('економічна конкуренція (конкуренція)')
    expect(q1.pairs[0].right).toMatch(/^змагання між суб’єктами господарювання/)
    expect(q1.pairs[3].left).toBe('антиконкурентні дії')
    expect(q1.distractors[0]).toMatch(/^досягнення суб’єктом господарювання монопольного/)
  })

  it('Q8 left keeps its words but not the colon; Q10 right loses a leading "це"', () => {
    expect(questions[7].pairs[0].left).toBe('за суб’єктним складом розрізняють')
    expect(questions[9].pairs[0].right).toMatch(/^юридичний акт локальної дії/)
    for (const q of questions) for (const p of q.pairs) expect(p.left).not.toMatch(/(це|[–:-])$/)
  })
})

// ───────────────────────── glossary ─────────────────────────

describe('terms-2025.docx (glossary)', () => {
  const { sections, terms, issues } = parseTerms()

  it('has 91 terms in 11 sections, no errors or warnings', () => {
    expect(terms).toHaveLength(91)
    expect(sections).toHaveLength(11)
    expect(sections[0]).toBe('Теорія економічного (господарського) права та правовідносини')
    expect(sections.at(-1)).toBe('Банкрутство')
    expect(issues.errors).toEqual([])
    expect(issues.warnings).toEqual([])
    for (const s of sections) expect(terms.some((t) => t.section === s), s).toBe(true)
  })

  it('every keyPhrase is an exact substring of its definition', () => {
    let n = 0
    for (const t of terms)
      for (const k of t.keyPhrases ?? []) {
        expect(t.definition.includes(k), `${t.term}: «${k}»`).toBe(true)
        expect(k).toBe(k.trim())
        n++
      }
    expect(n).toBeGreaterThan(50)
  })

  it('definitions are cleaned: no leading separator / "це", no double spaces', () => {
    for (const t of terms) {
      expect(t.definition, t.term).not.toMatch(/^([–—-]|це\s|є\s)/)
      expect(t.definition, t.term).not.toMatch(/\s{2}/)
      expect(t.term, t.term).not.toMatch(/[–—:]\s*$|\sце$|^\d/)
    }
  })

  const byTerm = (name) => terms.find((t) => t.term === name)

  it('first term, with section', () => {
    const t = terms[0]
    expect(t.term).toBe('Майново-господарські зобов’язання')
    expect(t.section).toBe('Теорія економічного (господарського) права та правовідносини')
    expect(t.definition).toMatch(/^цивільно-правові зобов'язання, що виникають між учасниками/)
    expect(t.keyPhrases).toBeUndefined()
  })

  it('"Підприємництво": underlined italic phrases become keyPhrases', () => {
    expect(byTerm('Підприємництво').keyPhrases).toEqual([
      'самостійна',
      'ініціативна',
      'систематична',
      'на власний ризик',
      'з метою',
      'одержання прибутку',
    ])
  })

  it('separator inside the bold term ("Унітарне підприємство – " + "це …")', () => {
    const t = byTerm('Унітарне підприємство')
    expect(t.definition).toBe('підприємство, яке створюється одним засновником, який виділяє необхідне для того майно.')
    expect(t.keyPhrases).toEqual(['одним засновником'])
  })

  it('bold split across runs and a non-bold hyphen inside the term', () => {
    expect(byTerm('Ліцензування')).toBeDefined()
    expect(byTerm('Адміністративно-господарські санкції').definition).toMatch(/^заходи організаційно-правового/)
    expect(byTerm('Значний контрольний пакет акцій').keyPhrases).toEqual(['75', 'публічного'])
    expect(byTerm('Єдиний державний реєстр юридичних осіб, фізичних осіб-підприємців та громадських формувань (ЄДР)')).toBeDefined()
  })

  it('"X є …" form', () => {
    expect(byTerm('Філією').definition).toBe(
      'відокремлений підрозділ юридичної особи, що розташований поза її місцезнаходженням та здійснює всі або частину її функцій.',
    )
    expect(byTerm('Право оперативного управління').definition).toMatch(/^речовим правом суб’єкта господарювання/)
  })
})

// ───────────────────────── ids & full build ─────────────────────────

describe('ids', () => {
  it('are stable across two runs', () => {
    const ids = () => [...parseL2().questions, ...parseL3().questions, ...parseTerms().terms].map((x) => x.id)
    expect(ids()).toEqual(ids())
  })

  it('have the documented shape and are unique site-wide', () => {
    const qs = [...parseL2().questions, ...parseL3().questions]
    const ts = parseTerms().terms
    for (const q of qs) expect(q.id).toMatch(/^q_[0-9a-f]{10}$/)
    for (const t of ts) expect(t.id).toMatch(/^t_[0-9a-f]{10}$/)
    const all = [...qs, ...ts].map((x) => x.id)
    expect(new Set(all).size).toBe(all.length)
  })

  it('do not depend on choice order, but do depend on content', () => {
    const a = ['• Так', { color: '92D050' }]
    const b = ['o Ні', { color: 'FF0000' }]
    const id = (...opts) => parseTests(doc(para('1. Питання:'), ...opts.map((o) => para(o)))).questions[0].id
    expect(id(a, b)).toBe(id(b, a))
    expect(id(a, b)).not.toBe(id(a, ['o Ні!', { color: 'FF0000' }]))
  })
})

describe('full build from sources/manifest.json', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, 'sources', rel))
  const exists = (rel) => fs.existsSync(path.join(ROOT, 'sources', rel))
  const result = buildContent(manifest, read, { exists })

  it('succeeds and produces subjects + 5 sets + 1 glossary', () => {
    expect(result.manifestIssues.filter((i) => i.level === 'error')).toEqual([])
    expect(result.ok).toBe(true)
    expect([...result.files.keys()].sort()).toEqual([
      'glossary.hp-terms.json',
      'set.hp-level-2.json',
      'set.hp-level-3.json',
      'set.mzpl-level-2.json',
      'set.mzpl-level-3.json',
      'set.tsyfr-level-1.json',
      'subjects.json',
    ])
    expect(result.files.get('subjects.json')).toEqual([
      { id: 'hospodarske-pravo', slug: 'hospodarske-pravo', title: 'Господарське право', emoji: '⚖️', setIds: ['hp-level-2', 'hp-level-3'], glossaryIds: ['hp-terms'] },
      { id: 'mzpl', slug: 'mzpl', title: 'Міжнародний захист прав людини', emoji: '🌍', setIds: ['mzpl-level-2', 'mzpl-level-3'], glossaryIds: [] },
      { id: 'tsyfrovizatsiia', slug: 'tsyfrovizatsiia', title: 'Цифровізація юридичної діяльності', emoji: '💻', setIds: ['tsyfr-level-1'], glossaryIds: [] },
    ])
    expect(result.files.get('set.tsyfr-level-1.json').questions).toHaveLength(60)
    expect(result.files.get('set.mzpl-level-2.json')).toMatchObject({ id: 'mzpl-level-2', slug: 'testy-2-riven', subjectId: 'mzpl', level: 2 })
    expect(result.files.get('set.mzpl-level-2.json').date).toBeUndefined()
    const s2 = result.files.get('set.hp-level-2.json')
    expect(s2).toMatchObject({ id: 'hp-level-2', slug: 'testy-2-riven', title: 'Тести · ІІ рівень', level: 2, date: '2024-11-11', source: 'tests-level-2.docx' })
    expect(result.files.get('set.hp-level-3.json')).toMatchObject({ level: 3, date: '2024-11-14' })
    expect(result.files.get('glossary.hp-terms.json')).toMatchObject({ slug: 'terminy', title: 'Ключові терміни 2025', subjectId: 'hospodarske-pravo' })
  })

  it('src/content/generated is up to date with sources (run `npm run import` if this fails)', () => {
    for (const [name, value] of result.files) {
      const onDisk = fs.readFileSync(path.join(GENERATED, name), 'utf8').replace(/\r\n/g, '\n')
      expect(onDisk, name).toBe(toJson(value))
    }
  })

  it('auto-detects the kind of each real source', () => {
    expect(detectKind(L2.documentXml).kind).toBe('multi')
    expect(detectKind(L3.documentXml).kind).toBe('match')
    expect(detectKind(TERMS.documentXml).kind).toBe('glossary')
  })
})

// ───────────────────────── units on synthetic documents ─────────────────────────

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const run = (t, { color, b, u, i } = {}) =>
  `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${u ? '<w:u w:val="single"/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
const para = (...runs) => `<w:p>${runs.map((r) => (typeof r === 'string' ? run(r) : run(r[0], r[1]))).join('')}</w:p>`
const cell = (t) => `<w:tc>${para(t)}</w:tc>`
const table = (rows) => `<w:tbl>${rows.map((r) => `<w:tr>${r.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`
const doc = (...blocks) => `<?xml version="1.0"?><w:document ${W}><w:body>${blocks.join('')}</w:body></w:document>`

describe('colour classification by hue', () => {
  it.each([
    ['92D050', 'green'],
    ['00B050', 'green'],
    ['00FF00', 'green'],
    ['70AD47', 'green'],
    ['FF0000', 'red'],
    ['C00000', 'red'],
    ['E60000', 'red'],
    ['000000', null],
    ['808080', null],
    ['0070C0', null],
    ['FFC000', null],
    [null, null],
  ])('%s → %s', (hex, want) => expect(classifyColor(hex)).toBe(want))
})

describe('hint parsing', () => {
  it.each([
    ['X (три правильні відповіді):', 3],
    ['X (одна правильна відповідь)', 1],
    ['X (п’ять правильних відповідей)', 5],
    ["X (п'ять правильних відповідей)", 5],
    ['X (пʼять правильних відповідей)', 5],
    ['X (оберіть 4 правильні відповіді)', 4],
  ])('%s → %i', (s, n) => expect(parseHint(s).count).toBe(n))
  it('strips hint and dangling colon', () => {
    expect(stripHint('Ознаками є (дві правильні відповіді):')).toBe('Ознаками є')
    expect(stripHint('Які процедури (три правильні відповіді)? ')).toBe('Які процедури?')
    expect(parseHint('без підказки')).toBeNull()
  })
})

describe('synthetic test documents', () => {
  it('colour wins over a contradicting glyph, with a warning; missing hint → expectedCount = #green', () => {
    const xml = doc(
      para('1. Питання:'),
      para(['• Перший', { color: '00B050' }]),
      para(['• Другий', { color: 'C00000' }]),
      para(['o Третій', { color: 'FF0000' }]),
    )
    const { questions, issues } = parseTests(xml)
    expect(correctTexts(questions[0])).toEqual(['Перший'])
    expect(questions[0].expectedCount).toBe(1)
    expect(questions[0].prompt).toBe('Питання')
    expect(issues.warnings).toHaveLength(1)
    expect(issues.warnings[0].message).toMatch(/glyph "•" says correct — using the colour/)
  })

  it('errors on a question with no correct option', () => {
    const xml = doc(para('1. Питання (одна правильна відповідь):'), para(['o А', { color: 'FF0000' }]), para(['o Б', { color: 'FF0000' }]))
    expect(parseTests(xml).issues.errors.map((e) => e.message).join()).toMatch(/no correct option/)
  })

  it('two-column match tables: [left | right], empty left = distractor', () => {
    const xml = doc(
      para(['2. Встановіть відповідність між поняттями:', { b: true }]),
      table([
        ['альфа – це', 'перше'],
        ['бета – це', 'друге'],
        ['', 'зайве'],
      ]),
    )
    const { questions, issues } = parseTests(xml)
    expect(issues.errors).toEqual([])
    expect(questions[0]).toMatchObject({
      kind: 'match',
      number: 2,
      ordered: false,
      pairs: [
        { id: 'p1', left: 'альфа', right: 'перше' },
        { id: 'p2', left: 'бета', right: 'друге' },
      ],
      distractors: ['зайве'],
    })
  })

  it('stale manifest override is an error', () => {
    const xml = doc(para('1. Питання (одна правильна відповідь):'), para(['• А', { color: '92D050' }]), para(['o Б', { color: 'FF0000' }]))
    const { issues } = parseTests(xml, { overrides: [{ number: 9, expectedCount: 1, reason: 'test reason' }] })
    expect(issues.errors.map((e) => e.message).join()).toMatch(/matches no multiple-answer question/)
  })

  it('glossary: heading, bold term, separators, key phrases', () => {
    const num = '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>'
    const np = (...runs) => para(...runs).replace('<w:p>', `<w:p>${num}`)
    const xml = doc(
      para(['Розділ', { b: true, i: true, u: true }]),
      np(['Термін', { b: true }], ' – це опис з ', ['ключем', { u: true }], ';'),
      np(['Інший', { b: true }], ' є щось ', ['важливе.', { u: true }]),
    )
    const { sections, terms, issues } = parseGlossary(xml)
    expect(issues.errors).toEqual([])
    expect(sections).toEqual(['Розділ'])
    expect(terms[0]).toMatchObject({ term: 'Термін', definition: 'опис з ключем', section: 'Розділ', keyPhrases: ['ключем'] })
    expect(terms[1]).toMatchObject({ term: 'Інший', definition: 'щось важливе.', keyPhrases: ['важливе'] })
  })
})

describe('manifest validation', () => {
  it('accepts the real manifest', () => {
    expect(validateManifest(manifest)).toEqual([])
  })
  it('reports bad ids, kinds, dates, duplicates and typos', () => {
    const bad = {
      subjects: [
        {
          id: 'Bad Id',
          title: 'X',
          files: [
            { file: 'a.docx', id: 'x', kind: 'quiz', title: 'A', date: '11.11.2024' },
            { file: 'b.docx', id: 'x', title: 'B', levle: 2 },
            { file: 'c.pdf', id: 'c', title: 'C', overrides: [{ number: 1, expectedCount: 2 }] },
          ],
        },
      ],
    }
    const msgs = validateManifest(bad).map((i) => `${i.level}: ${i.message}`)
    expect(msgs.join('\n')).toMatch(/lowercase slug/)
    expect(msgs.join('\n')).toMatch(/"kind" must be one of/)
    expect(msgs.join('\n')).toMatch(/ISO date/)
    expect(msgs.join('\n')).toMatch(/duplicate output id "x"/)
    expect(msgs.join('\n')).toMatch(/warning: unknown key "levle"/)
    expect(msgs.join('\n')).toMatch(/\.docx file name/)
    expect(msgs.join('\n')).toMatch(/"reason" is required/)
  })
  it('checks URL slugs: format, reserved words, duplicates per subject', () => {
    const m = {
      subjects: [
        { id: 'a', slug: 'statystyka', title: 'A', files: [] },
        { id: 'b', slug: 'Bad Slug', title: 'B', files: [] },
        {
          id: 'c',
          title: 'C',
          files: [
            { file: 'x.docx', id: 'c-1', slug: 'testy', title: 'X' },
            { file: 'y.docx', id: 'c-2', slug: 'testy', title: 'Y' },
            { file: 'z.docx', id: 'c-3', title: 'Z' },
          ],
        },
        { id: 'd', slug: 'c', title: 'D', files: [{ file: 'w.docx', id: 'd-1', slug: 'testy', title: 'W' }] },
      ],
    }
    const msgs = validateManifest(m).map((i) => `${i.level}: ${i.message}`).join('\n')
    expect(msgs).toMatch(/subject slug "statystyka" is taken/)
    expect(msgs).toMatch(/"slug" must be a URL slug/)
    expect(msgs).toMatch(/duplicate slug "testy" in this subject/)
    expect(msgs).toMatch(/duplicate subject slug "c"/) // subject c has no slug → its id is its slug
    expect(msgs.match(/duplicate slug/g)).toHaveLength(1) // same item slug in another subject is fine
  })
  it('extracts dates from file names', () => {
    expect(dateFromFileName('Тести 11.11.2024.docx')).toBe('2024-11-11')
    expect(dateFromFileName('tests-2024-11-14.docx')).toBe('2024-11-14')
    expect(dateFromFileName('tests-level-2.docx')).toBeUndefined()
  })
})
