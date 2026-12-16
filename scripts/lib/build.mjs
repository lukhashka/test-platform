// Turn a manifest + source files into the generated JSON content.
// Pure apart from the injected `readSource` function, so tests can call it.

import { readDocx, parseDocument } from './docx.mjs'
import { detectKind } from './detect.mjs'
import { parseTests } from './parse-tests.mjs'
import { parseGlossary } from './parse-glossary.mjs'
import { parseStyledTests, usesStyledTemplate } from './parse-styled.mjs'
import { parseBoldTests, parseKeyedTests, usesBoldKey } from './parse-bold.mjs'
import { parseJsonSet } from './parse-json.mjs'
import { validateManifest, dateFromFileName, slugOf, isGuideFile, isJsonSetFile, GUIDE_KIND, JSON_SET_KIND } from './manifest.mjs'
import { Issues } from './util.mjs'

/**
 * Parse one .docx buffer.
 * @param {Uint8Array} buffer
 * @param {string|undefined} kind  multi | match | tests | glossary | undefined (auto)
 * @param {{ overrides?: any[] }} [opts]  overrides from the manifest entry (tests only)
 */
export function parseDocxBuffer(buffer, kind, opts = {}) {
  const issues = new Issues()
  const { documentXml, stylesXml } = readDocx(buffer)
  let detected = null
  if (opts.answerKey) {
    const blocks = parseDocument(documentXml, { stylesXml })
    const { questions, kinds } = parseKeyedTests(blocks, opts.answerKey, { issues })
    issues.note('doc', 'answers taken from the separate answer key (the document has no marked answers)')
    return { kind: kind ?? 'multi', questions, kinds, issues, detected }
  }
  if (!kind) {
    detected = detectKind(documentXml, { stylesXml })
    if (!detected.kind) {
      issues.error('doc', `cannot auto-detect the kind: ${detected.reason}. Set "kind" in the manifest.`)
      return { kind: null, issues }
    }
    kind = detected.kind
    issues.note('doc', `kind auto-detected as "${kind}" (${detected.reason})`)
  }
  if (kind === 'glossary') {
    const { sections, terms } = parseGlossary(documentXml, { stylesXml, issues })
    return { kind, sections, terms, issues, detected }
  }
  const blocks = parseDocument(documentXml, { stylesXml })
  let questions, kinds
  if (usesStyledTemplate(blocks)) {
    // style-based (Moodle) template: questions are marked by paragraph style names
    if (opts.overrides?.length) issues.error('manifest', '"overrides" are not supported for styled-template documents')
    ;({ questions, kinds } = parseStyledTests(blocks, { issues }))
  } else if (usesBoldKey(blocks)) {
    // bold-key documents: the correct option is set in bold
    if (opts.overrides?.length) issues.error('manifest', '"overrides" are not supported for bold-key documents')
    ;({ questions, kinds } = parseBoldTests(blocks, { issues }))
  } else ({ questions, kinds } = parseTests(documentXml, { stylesXml, issues, overrides: opts.overrides }))
  if (kind === 'multi' && kinds.match) issues.warn('doc', `kind is "multi" but ${kinds.match} matching task(s) were found (use kind "tests" for mixed files)`)
  if (kind === 'match' && kinds.multi) issues.warn('doc', `kind is "match" but ${kinds.multi} multiple-answer question(s) were found (use kind "tests" for mixed files)`)
  return { kind, questions, kinds, issues, detected }
}

/**
 * Read a guide page (Markdown, UTF-8): drop a BOM, normalise line ends, trim
 * leading blank lines and trailing whitespace. Returns the text plus a short outline for the report.
 * @param {Uint8Array} buffer
 */
export function parseGuideBuffer(buffer) {
  const issues = new Issues()
  const markdown = new TextDecoder('utf-8', { fatal: true }) // invalid UTF-8 throws → "cannot read"
    .decode(buffer)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+|\s+$/g, '')
  if (!markdown) issues.error('doc', 'the guide is empty')
  // headings outside fenced code blocks
  const headings = []
  let fence = false
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    else if (!fence && /^#{1,3}\s+\S/.test(line)) headings.push(line.replace(/^#+\s+/, ''))
  }
  if (fence) issues.warn('doc', 'a fenced code block (```) is never closed')
  return { kind: GUIDE_KIND, markdown, headings, issues }
}

/**
 * @param {any} manifest  parsed sources/manifest.json
 * @param {(relPath: string) => Uint8Array} readSource  relPath relative to sources/
 * @param {{ exists?: (relPath: string) => boolean }} [opts]
 * @returns {{ files: Map<string, any>, report: any[], manifestIssues: any[], ok: boolean }}
 *   files: output file name → JSON value; report: one entry per manifest file
 */
export function buildContent(manifest, readSource, opts = {}) {
  const manifestIssues = validateManifest(manifest, opts)
  const files = new Map()
  const report = []
  if (manifestIssues.some((i) => i.level === 'error')) return { files, report, manifestIssues, ok: false }

  const subjects = []
  for (const s of manifest.subjects) {
    const subject = { id: s.id, slug: slugOf(s), title: s.title, emoji: s.emoji ?? '📘', setIds: [], glossaryIds: [] }
    const guideIds = []
    subjects.push(subject)
    for (const f of s.files) {
      const rel = `${s.id}/${f.file}`
      const entry = { id: f.id, file: rel, kind: f.kind ?? null, count: 0, issues: new Issues() }
      report.push(entry)
      let parsed
      if (isGuideFile(f)) {
        try {
          parsed = parseGuideBuffer(readSource(rel))
        } catch (e) {
          entry.issues.error('file', `cannot read ${rel}: ${e.message}`)
          continue
        }
        Object.assign(entry, { issues: parsed.issues, kind: parsed.kind, parsed, practice: f.practice ?? [] })
        const sections = parsed.headings.length
        entry.detail = `${parsed.markdown.length} chars, ${sections} heading${sections === 1 ? '' : 's'}${f.practice?.length ? ` → practice: ${f.practice.join(', ')}` : ''}`
        const g = { id: f.id, slug: slugOf(f), subjectId: s.id, title: f.title }
        if (f.summary) g.summary = f.summary.trim()
        g.markdown = parsed.markdown
        if (f.practice?.length) g.practiceSetIds = [...f.practice]
        files.set(`guide.${f.id}.json`, g)
        guideIds.push(f.id)
        continue
      }
      try {
        if (isJsonSetFile(f)) {
          // hand-written set: questions, extras, intro and "unverified" come from the file itself
          parsed = { ...parseJsonSet(new TextDecoder('utf-8', { fatal: true }).decode(readSource(rel))), kind: JSON_SET_KIND }
        } else {
          const answerKey = f.answerKey ? JSON.parse(new TextDecoder().decode(readSource(`${s.id}/${f.answerKey}`))) : undefined
          parsed = parseDocxBuffer(readSource(rel), f.kind, { overrides: f.overrides, answerKey })
        }
      } catch (e) {
        entry.issues.error('file', `cannot read ${rel}: ${e.message}`)
        continue
      }
      entry.issues = parsed.issues
      entry.kind = parsed.kind
      entry.parsed = parsed
      if (!parsed.kind) continue

      if (parsed.kind === 'glossary') {
        entry.count = parsed.terms.length
        entry.detail = `${parsed.terms.length} terms in ${parsed.sections.length} sections`
        const g = { id: f.id, slug: slugOf(f), subjectId: s.id, title: f.title, source: f.file, sections: parsed.sections, terms: parsed.terms }
        files.set(`glossary.${f.id}.json`, g)
        subject.glossaryIds.push(f.id)
      } else {
        entry.count = parsed.questions.length
        entry.detail = `${parsed.questions.length} questions (${parsed.kinds.multi} multi, ${parsed.kinds.match} match${parsed.kinds.gap ? `, ${parsed.kinds.gap} gap` : ''})`
        const set = { id: f.id, slug: slugOf(f), subjectId: s.id, title: f.title }
        if (f.level !== undefined) set.level = f.level
        set.source = f.file
        const date = f.date ?? dateFromFileName(f.file)
        if (date) set.date = date
        if (f.answerKey || parsed.unverified) set.unverified = true // answers drafted without the lecturer's key
        if (parsed.intro) set.intro = parsed.intro
        set.questions = parsed.questions
        files.set(`set.${f.id}.json`, set)
        subject.setIds.push(f.id)
      }
      if (f.expect !== undefined && f.expect !== entry.count)
        entry.issues.error('manifest', `expected ${f.expect} ${parsed.kind === 'glossary' ? 'terms' : 'questions'} ("expect"), parsed ${entry.count}`)
    }
    // Only subjects that have guides get the key, so the others' JSON stays as it was.
    if (guideIds.length) subject.guideIds = guideIds
  }

  // A guide's "practice" buttons must lead to test sets that exist.
  for (const e of report)
    for (const id of e.practice ?? [])
      if (!files.has(`set.${id}.json`)) e.issues.error('manifest', `"practice": "${id}" is not a test set id in the manifest`)

  // Item ids must be unique across the whole site (progress is keyed by them).
  const owner = new Map()
  for (const e of report) {
    const items = e.parsed?.questions ?? e.parsed?.terms ?? []
    for (const it of items) {
      if (owner.has(it.id)) {
        const base = it.id
        let n = 2
        while (owner.has(`${base}_${n}`)) n++
        it.id = `${base}_${n}`
        e.issues.warn(it.number !== undefined ? `Q${it.number}` : `term "${it.term}"`, `same content as an item in ${owner.get(base)} (id ${base}) → renamed to ${it.id}`)
      }
      owner.set(it.id, e.id)
    }
  }

  files.set('subjects.json', subjects)
  const ok = report.every((e) => e.issues.errors.length === 0)
  return { files, report, manifestIssues, ok }
}

/** Deterministic JSON text: 2-space indent, LF, trailing newline. */
export function toJson(value) {
  return JSON.stringify(value, null, 2) + '\n'
}
