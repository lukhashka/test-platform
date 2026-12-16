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
import { parseJsonSet } from './lib/parse-json.mjs'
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

  it('succeeds and produces one file per manifest entry + subjects.json', () => {
    expect(result.manifestIssues.filter((i) => i.level === 'error')).toEqual([])
    expect(result.ok).toBe(true)
    // .md → guide page; hp-terms is the only glossary; everything else is a test set
    const expected = manifest.subjects
      .flatMap((s) => s.files)
      .map((f) => `${/\.md$/i.test(f.file) ? 'guide' : f.id === 'hp-terms' ? 'glossary' : 'set'}.${f.id}.json`)
    expect([...result.files.keys()].sort()).toEqual([...expected, 'subjects.json'].sort())
    for (const name of ['glossary.hp-terms.json', 'set.hp-level-2.json', 'set.hp-level-3.json', 'set.mzpl-level-2.json', 'set.mzpl-level-3.json', 'set.tsyfr-level-1.json', 'set.tsyfr-level-2.json'])
      expect(result.files.has(name), name).toBe(true)
    const subjects = result.files.get('subjects.json')
    // subjects without guides keep the exact old shape (no "guideIds" key)
    expect(subjects.slice(0, 2)).toEqual([
      { id: 'hospodarske-pravo', slug: 'hospodarske-pravo', title: 'Господарське право', emoji: '⚖️', setIds: ['hp-level-2', 'hp-level-3'], glossaryIds: ['hp-terms'] },
      { id: 'mzpl', slug: 'mzpl', title: 'Міжнародний захист прав людини', emoji: '🌍', setIds: ['mzpl-zbirka-1', 'mzpl-level-2', 'mzpl-level-3', 'mzpl-zbirka-2', 'mzpl-zbirka-3'], glossaryIds: [] },
    ])
    expect(subjects[2]).toMatchObject({ id: 'tsyfrovizatsiia', slug: 'tsyfrovizatsiia', title: 'Цифровізація юридичної діяльності', emoji: '💻', glossaryIds: [] })
    expect(subjects[2].setIds.slice(0, 2)).toEqual(['tsyfr-level-1', 'tsyfr-level-2'])
    expect(result.files.get('set.tsyfr-level-1.json').questions).toHaveLength(60)
    const keyed = result.files.get('set.tsyfr-level-2.json')
    expect(keyed.unverified).toBe(true)
    expect(keyed.questions).toHaveLength(20)
    expect(keyed.questions.every((q) => q.explanation && q.confidence)).toBe(true)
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

// ───────────────────────── guide pages (.md) ─────────────────────────

describe('guide pages (.md entries)', () => {
  const L3_BYTES = fs.readFileSync(path.join(SRC, 'tests-level-3.docx'))
  const MD = '﻿# Як шукати\r\n\r\nВступ **жирно**.\r\n\r\n```\r\n# not a heading\r\n```\r\n\r\n## Крок 1\r\n\r\nТекст\r\n\r\n\r\n'
  const mk = (guide = {}) => ({
    subjects: [
      {
        id: 'x',
        title: 'X',
        emoji: '💻',
        files: [
          { file: 't.docx', id: 'x-set', slug: 'testy', title: 'T' },
          { file: 'g.md', id: 'x-guide', slug: 'instruktsiia', title: 'Інструкція', summary: ' Коротко ', practice: ['x-set'], ...guide },
        ],
      },
      { id: 'y', title: 'Y', files: [{ file: 't.docx', id: 'y-set', title: 'T' }] },
    ],
  })
  const read = (md = MD) => (rel) => (rel.endsWith('.md') ? (typeof md === 'string' ? Buffer.from(md, 'utf8') : md) : L3_BYTES)

  it('becomes guide.<id>.json with normalised markdown; only its subject gets guideIds', () => {
    const r = buildContent(mk(), read())
    expect(r.ok).toBe(true)
    expect(r.files.get('guide.x-guide.json')).toEqual({
      id: 'x-guide',
      slug: 'instruktsiia',
      subjectId: 'x',
      title: 'Інструкція',
      summary: 'Коротко',
      markdown: '# Як шукати\n\nВступ **жирно**.\n\n```\n# not a heading\n```\n\n## Крок 1\n\nТекст',
      practiceSetIds: ['x-set'],
    })
    const [x, y] = r.files.get('subjects.json')
    expect(x).toEqual({ id: 'x', slug: 'x', title: 'X', emoji: '💻', setIds: ['x-set'], glossaryIds: [], guideIds: ['x-guide'] })
    expect(Object.keys(y)).toEqual(['id', 'slug', 'title', 'emoji', 'setIds', 'glossaryIds']) // no guideIds key
    const entry = r.report.find((e) => e.id === 'x-guide')
    expect(entry.kind).toBe('guide')
    expect(entry.parsed.headings).toEqual(['Як шукати', 'Крок 1']) // fenced "# not a heading" skipped
    expect(entry.detail).toMatch(/2 headings → practice: x-set/)
  })

  it('optional fields stay out of the JSON when absent', () => {
    const r = buildContent(mk({ summary: undefined, practice: undefined }), read())
    expect(Object.keys(r.files.get('guide.x-guide.json'))).toEqual(['id', 'slug', 'subjectId', 'title', 'markdown'])
  })

  it('errors on unknown practice ids, empty files and invalid UTF-8', () => {
    const unknown = buildContent(mk({ practice: ['x-set', 'nope'] }), read())
    expect(unknown.ok).toBe(false)
    expect(unknown.report.find((e) => e.id === 'x-guide').issues.errors[0].message).toMatch(/"nope" is not a test set id/)
    expect(buildContent(mk(), read(' \n\n')).ok).toBe(false)
    const bad = buildContent(mk(), read(Uint8Array.from([0x23, 0x20, 0xff, 0xfe])))
    expect(bad.report.find((e) => e.id === 'x-guide').issues.errors[0].message).toMatch(/cannot read/)
  })

  it('manifest: kind by extension, guide-only keys, one URL space with sets', () => {
    const msgs = (m) => validateManifest(m).map((i) => `${i.level}: ${i.message}`).join('\n')
    expect(msgs(mk())).toBe('')
    expect(msgs(mk({ kind: 'guide' }))).toBe('')
    expect(msgs(mk({ kind: 'multi' }))).toMatch(/error: a \.md file is a guide page/)
    expect(msgs(mk({ slug: 'testy' }))).toMatch(/error: duplicate slug "testy" in this subject \(sets, glossaries and guides/)
    expect(msgs(mk({ practice: 'x-set' }))).toMatch(/error: "practice" must be an array/)
    expect(msgs(mk({ summary: '' }))).toMatch(/error: "summary" must be a non-empty string/)
    expect(msgs(mk({ expect: 3 }))).toMatch(/warning: "expect" is ignored for guides/)
    const docxGuide = { subjects: [{ id: 'z', title: 'Z', files: [{ file: 'a.docx', id: 'z-a', title: 'A', kind: 'guide', summary: 'S' }] }] }
    expect(msgs(docxGuide)).toMatch(/error: "kind": "guide" needs a \.md file/)
    expect(msgs(docxGuide)).toMatch(/warning: "summary"\/"practice" are only used for guides/)
  })
})

// ───────────────────────── hand-written sets (.json) ─────────────────────────

describe('hand-written test sets (.json entries)', () => {
  const SET = {
    $comment: 'ignored',
    intro: 'Перший абзац.\n\nДругий абзац.',
    unverified: true,
    questions: [
      {
        kind: 'multi',
        prompt: ' Оберіть дві правильні ',
        choices: [
          { text: 'Так', correct: true },
          { text: 'Ні', correct: false },
          { text: 'Мабуть', correct: true },
        ],
        explanation: 'Бо так.',
        confidence: 'medium',
        badge: 'Від помічника',
      },
      {
        kind: 'gap',
        prompt: 'Впишіть перші 5 символів хешу',
        before: 'Хеш транзакції починається з',
        answers: ['6e0d7'],
        exact: true,
        links: [{ label: 'Відкрити в оглядачі', href: 'https://mempool.space/tx/abc' }],
      },
      { kind: 'gap', prompt: 'Номер блоку', answers: ['806577'] },
    ],
  }
  const mk = (file = 's.json') => ({ subjects: [{ id: 'x', title: 'X', files: [{ file, id: 'x-hand', slug: 'testy-3-riven', title: 'Т', level: 3, expect: 3 }] }] })
  const read = (value) => () => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8')

  it('becomes set.<id>.json with ids, numbers, extras, intro and unverified', () => {
    const r = buildContent(mk(), read(SET))
    expect(r.ok).toBe(true)
    const set = r.files.get('set.x-hand.json')
    expect(Object.keys(set)).toEqual(['id', 'slug', 'subjectId', 'title', 'level', 'source', 'unverified', 'intro', 'questions'])
    expect(set).toMatchObject({ id: 'x-hand', slug: 'testy-3-riven', level: 3, source: 's.json', unverified: true, intro: 'Перший абзац.\n\nДругий абзац.' })
    const [m, g, n] = set.questions
    expect(m).toEqual({
      id: m.id,
      kind: 'multi',
      number: 1,
      prompt: 'Оберіть дві правильні',
      expectedCount: 2,
      choices: [
        { id: 'a', text: 'Так', correct: true },
        { id: 'b', text: 'Ні', correct: false },
        { id: 'c', text: 'Мабуть', correct: true },
      ],
      explanation: 'Бо так.',
      confidence: 'medium',
      badge: 'Від помічника',
    })
    expect(m.id).toMatch(/^q_[0-9a-f]{10}$/)
    expect(g).toMatchObject({ kind: 'gap', number: 2, before: 'Хеш транзакції починається з', after: '', answers: ['6e0d7'], exact: true })
    expect(g.links).toEqual([{ label: 'Відкрити в оглядачі', href: 'https://mempool.space/tx/abc' }])
    expect(n.exact).toBeUndefined()
    expect(r.report[0].kind).toBe('set')
  })

  it('ids are content hashes: stable, independent of choice order', () => {
    const a = parseJsonSet(JSON.stringify(SET)).questions
    const reordered = structuredClone(SET)
    reordered.questions[0].choices.reverse()
    expect(parseJsonSet(JSON.stringify(reordered)).questions[0].id).toBe(a[0].id)
    expect(parseJsonSet(JSON.stringify(SET)).questions.map((q) => q.id)).toEqual(a.map((q) => q.id))
  })

  it('errors: unknown kind, no correct choice, empty answers, bad link, expectedCount mismatch, bad JSON', () => {
    const errs = (questions) => parseJsonSet(JSON.stringify({ questions })).issues.errors.map((e) => `${e.where}: ${e.message}`).join('\n')
    expect(errs([{ kind: 'table', prompt: 'P' }])).toMatch(/Q1: "kind" must be one of multi, gap, match, order/)
    expect(errs([{ kind: 'multi', prompt: 'P', choices: [{ text: 'a', correct: false }, { text: 'b', correct: false }] }])).toMatch(/no correct choice/)
    expect(errs([{ kind: 'gap', prompt: 'P', answers: [] }])).toMatch(/"answers" must be a non-empty array/)
    expect(errs([{ kind: 'gap', prompt: 'P', answers: [' '] }])).toMatch(/"answers" must be a non-empty array/)
    expect(errs([{ kind: 'gap', prompt: 'P', answers: ['x'], links: [{ label: 'L', href: 'http://example.com' }] }])).toMatch(/links\[0\] must be/)
    expect(errs([{ kind: 'gap', prompt: 'P', answers: ['x'], links: [{ label: 'L', href: 'javascript:alert(1)' }] }])).toMatch(/links\[0\]/)
    expect(errs([{ kind: 'gap', prompt: 'P', answers: ['x'], confidence: 'sure' }])).toMatch(/"confidence" must be one of/)
    expect(errs([{ kind: 'multi', prompt: 'P', expectedCount: 2, choices: [{ text: 'a', correct: true }, { text: 'b', correct: false }] }])).toMatch(/"expectedCount" is 2/)
    expect(parseJsonSet('{ nope').issues.errors[0].message).toMatch(/not valid JSON/)
    expect(buildContent(mk(), read({ questions: [{ kind: 'gap', prompt: 'P', answers: [] }] })).ok).toBe(false)
  })

  it('warns on unknown keys; "expect" from the manifest is checked', () => {
    const r = parseJsonSet(JSON.stringify({ questoins: [], questions: [{ kind: 'gap', prompt: 'P', answers: ['x'], answer: 'x' }] }))
    expect(r.issues.warnings.map((w) => w.message).join('\n')).toMatch(/unknown key "questoins"[\s\S]*unknown key "answer"/)
    const short = buildContent(mk(), read({ questions: [{ kind: 'gap', prompt: 'P', answers: ['x'] }] }))
    expect(short.report[0].issues.errors[0].message).toMatch(/expected 3 questions/)
  })

  it('manifest: kind "set" by extension', () => {
    const msgs = (m) => validateManifest(m).map((i) => `${i.level}: ${i.message}`).join('\n')
    expect(msgs(mk())).toBe('')
    const withKind = mk()
    withKind.subjects[0].files[0].kind = 'multi'
    expect(msgs(withKind)).toMatch(/a \.json file is a hand-written test set/)
    withKind.subjects[0].files[0].kind = 'set'
    expect(msgs(withKind)).toBe('')
    expect(msgs({ subjects: [{ id: 'z', title: 'Z', files: [{ file: 'a.docx', id: 'z-a', title: 'A', kind: 'set' }] }] })).toMatch(/"kind": "set" needs a \.json file/)
  })
})

describe('hand-written match and order tasks (.json)', () => {
  const parse = (questions) => parseJsonSet(JSON.stringify({ questions }))

  it('turns "order" into an ordered match with place labels', () => {
    const r = parse([{ kind: 'order', prompt: 'Встановіть послідовність:', items: ['Ліга Націй', 'ООН', 'Рада Європи'] }])
    expect(r.issues.errors).toEqual([])
    const q = r.questions[0]
    expect(q).toMatchObject({ kind: 'match', ordered: true, distractors: [] })
    expect(q.pairs.map((p) => [p.id, p.right])).toEqual([['p1', 'Ліга Націй'], ['p2', 'ООН'], ['p3', 'Рада Європи']])
    expect(q.pairs[0].left).toBe('Перше місце')
    expect(r.kinds.match).toBe(1)
  })

  it('reads "match" pairs and distractors', () => {
    const r = parse([{ kind: 'match', prompt: 'Встановіть відповідність:', pairs: [{ left: 'Право на життя', right: 'ст. 2' }, { left: 'Заборона катування', right: 'ст. 3' }], distractors: ['ст. 7'], explanation: 'ЄКПЛ' }])
    expect(r.issues.errors).toEqual([])
    expect(r.questions[0]).toMatchObject({ kind: 'match', ordered: false, distractors: ['ст. 7'], explanation: 'ЄКПЛ' })
    expect(r.questions[0].pairs[1]).toEqual({ id: 'p2', left: 'Заборона катування', right: 'ст. 3' })
  })

  it('rejects too few pairs and repeated left sides', () => {
    expect(parse([{ kind: 'order', prompt: 'П', items: ['одне'] }]).issues.errors.length).toBe(1)
    expect(parse([{ kind: 'match', prompt: 'В', pairs: [{ left: 'a', right: '1' }, { left: 'A', right: '2' }] }]).issues.errors.map((e) => e.message).join()).toMatch(/same left/)
  })
})
