// Turn a manifest + source files into the generated JSON content.
// Pure apart from the injected `readSource` function, so tests can call it.

import { readDocx, parseDocument } from './docx.mjs'
import { detectKind } from './detect.mjs'
import { parseTests } from './parse-tests.mjs'
import { parseGlossary } from './parse-glossary.mjs'
import { parseStyledTests, usesStyledTemplate } from './parse-styled.mjs'
import { parseBoldTests, usesBoldKey } from './parse-bold.mjs'
import { validateManifest, dateFromFileName, slugOf } from './manifest.mjs'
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
    subjects.push(subject)
    for (const f of s.files) {
      const rel = `${s.id}/${f.file}`
      const entry = { id: f.id, file: rel, kind: f.kind ?? null, count: 0, issues: new Issues() }
      report.push(entry)
      let parsed
      try {
        parsed = parseDocxBuffer(readSource(rel), f.kind, { overrides: f.overrides })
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
        set.questions = parsed.questions
        files.set(`set.${f.id}.json`, set)
        subject.setIds.push(f.id)
      }
      if (f.expect !== undefined && f.expect !== entry.count)
        entry.issues.error('manifest', `expected ${f.expect} ${parsed.kind === 'glossary' ? 'terms' : 'questions'} ("expect"), parsed ${entry.count}`)
    }
  }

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
