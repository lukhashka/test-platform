#!/usr/bin/env node
// Import Word tests/glossaries (plus hand-written .json sets and Markdown guide pages)
// into src/content/generated/*.json.
//
//   node scripts/import-docx.mjs                 import everything in sources/manifest.json
//   node scripts/import-docx.mjs --dry-run       parse + print every question, write nothing
//   node scripts/import-docx.mjs --file <path> [--kind multi|match|tests|glossary] [--json]
//                                                parse one .docx (.json set, .md guide) ad hoc and print it
//   add --verbose to list notes (harmless normalisations) as well
//
// Exit code 1 if anything is an error (nothing is written in that case).
// See docs/ADDING_TESTS.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildContent, parseDocxBuffer, parseGuideBuffer, toJson } from './lib/build.mjs'
import { parseJsonSet } from './lib/parse-json.mjs'
import { KINDS } from './lib/detect.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCES = path.join(ROOT, 'sources')
const MANIFEST = path.join(SOURCES, 'manifest.json')
const OUT = path.join(ROOT, 'src', 'content', 'generated')
const GENERATED_RE = /^(?:set|glossary|guide)\..+\.json$/

// ───────────────────────── args ─────────────────────────

function parseArgs(argv) {
  const a = { dryRun: false, verbose: false, json: false, file: null, kind: undefined, help: false }
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]
    if (x === '--dry-run' || x === '-n') a.dryRun = true
    else if (x === '--verbose' || x === '-v') a.verbose = true
    else if (x === '--json') a.json = true
    else if (x === '--help' || x === '-h') a.help = true
    else if (x === '--file') a.file = argv[++i]
    else if (x === '--kind') a.kind = argv[++i]
    else if (x.startsWith('--file=')) a.file = x.slice(7)
    else if (x.startsWith('--kind=')) a.kind = x.slice(7)
    else throw new Error(`unknown argument "${x}" (try --help)`)
  }
  if (a.kind !== undefined && !KINDS.includes(a.kind)) throw new Error(`--kind must be one of ${KINDS.join(', ')}`)
  if (a.kind && !a.file) throw new Error('--kind is only used together with --file')
  return a
}

// ───────────────────────── printing ─────────────────────────

const SYM = { error: '✗ ERROR', warning: '⚠ WARN ', note: '· note ' }

function printIssues(issues, verbose, indent = '   ') {
  for (const i of issues) {
    if (i.level === 'note' && !verbose) continue
    console.log(`${indent}${SYM[i.level]} ${i.where}: ${i.message}`)
  }
}

function printQuestions(questions) {
  for (const q of questions) {
    if (q.kind === 'multi') {
      console.log(`\n  Q${q.number} [обери ${q.expectedCount}] ${q.prompt}   (${q.id})`)
      for (const c of q.choices) console.log(`     ${c.correct ? '✓' : '✗'} ${c.id}) ${c.text}`)
    } else if (q.kind === 'gap') {
      console.log(`\n  Q${q.number} [пропуск${q.exact ? ', точно' : ''}] ${q.prompt}   (${q.id})`)
      console.log(`     ${q.before}⟦${q.answers.join(' | ')}⟧${q.after}`)
    } else {
      console.log(`\n  Q${q.number} [${q.ordered ? 'послідовність' : 'відповідність'}] ${q.prompt}   (${q.id})`)
      for (const p of q.pairs) console.log(`     ${p.id}. ${p.left}  →  ${p.right}`)
      for (const d of q.distractors) console.log(`     ✗ (зайве) ${d}`)
    }
  }
}

function printGlossary(sections, terms) {
  for (const s of sections) {
    console.log(`\n  § ${s}`)
    for (const t of terms.filter((x) => x.section === s)) {
      console.log(`     • ${t.term} — ${t.definition}`)
      if (t.keyPhrases?.length) console.log(`         ключові: ${t.keyPhrases.map((k) => `«${k}»`).join(', ')}`)
    }
  }
}

function printParsed(parsed) {
  if (parsed.kind === 'guide') for (const h of parsed.headings) console.log(`  # ${h}`)
  else if (parsed.kind === 'glossary') printGlossary(parsed.sections, parsed.terms)
  else if (parsed.questions) printQuestions(parsed.questions)
}

function countLine(issues) {
  return `${issues.filter((i) => i.level === 'error').length} errors, ${issues.filter((i) => i.level === 'warning').length} warnings, ${issues.filter((i) => i.level === 'note').length} notes`
}

// ───────────────────────── modes ─────────────────────────

function runSingleFile(args) {
  const file = path.resolve(args.file)
  if (!fs.existsSync(file)) throw new Error(`file not found: ${file}`)
  const isGuide = /\.md$/i.test(file)
  const parsed = isGuide
    ? parseGuideBuffer(fs.readFileSync(file))
    : /\.json$/i.test(file)
      ? { ...parseJsonSet(fs.readFileSync(file, 'utf8')), kind: 'set' }
      : parseDocxBuffer(fs.readFileSync(file), args.kind)
  const issues = parsed.issues.list
  if (args.json) {
    const body = isGuide
      ? { markdown: parsed.markdown }
      : parsed.kind === 'glossary'
        ? { sections: parsed.sections, terms: parsed.terms }
        : { questions: parsed.questions ?? [] }
    console.log(toJson(body).trimEnd())
  } else {
    console.log(`${path.basename(file)} — kind: ${parsed.kind ?? '?'}`)
    printParsed(parsed)
  }
  console.log(`\n=== Report: ${countLine(issues)}`)
  printIssues(issues, args.verbose, '  ')
  if (!args.verbose && parsed.issues.notes.length) console.log('  (run with --verbose to see notes)')
  return parsed.issues.errors.length ? 1 : 0
}

function runManifest(args) {
  if (!fs.existsSync(MANIFEST)) throw new Error(`manifest not found: ${path.relative(ROOT, MANIFEST)}`)
  let manifest
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
  } catch (e) {
    throw new Error(`sources/manifest.json is not valid JSON: ${e.message}`)
  }
  const readSource = (rel) => fs.readFileSync(path.join(SOURCES, rel))
  const exists = (rel) => fs.existsSync(path.join(SOURCES, rel))
  const { files, report, manifestIssues, ok } = buildContent(manifest, readSource, { exists })

  if (manifestIssues.length) {
    console.log('=== sources/manifest.json')
    printIssues(manifestIssues, true)
  }
  if (manifestIssues.some((i) => i.level === 'error')) {
    console.log('\nManifest has errors — nothing imported.')
    return 1
  }

  if (args.dryRun) {
    for (const e of report) {
      console.log(`\n━━━ ${e.id} ← sources/${e.file}  [${e.kind ?? '?'}]`)
      if (e.parsed) printParsed(e.parsed)
    }
  }

  // Unaccounted .docx / .json / .md files are probably new tests someone forgot to list.
  const listed = new Set(report.map((e) => e.file))
  for (const s of manifest.subjects) for (const f of s.files) if (f.answerKey) listed.add(`${s.id}/${f.answerKey}`)
  const unlisted = []
  for (const dir of fs.readdirSync(SOURCES, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue
    for (const f of fs.readdirSync(path.join(SOURCES, dir.name)))
      if (/\.(?:docx|md|json)$/i.test(f) && !f.startsWith('~$') && !listed.has(`${dir.name}/${f}`)) unlisted.push(`${dir.name}/${f}`)
  }

  console.log('\n=== Import report')
  let total = 0
  for (const e of report) {
    const list = e.issues.list
    const mark = e.issues.errors.length ? '✗' : '✓'
    total += e.count
    console.log(`${mark} ${e.id.padEnd(14)} sources/${e.file}  [${e.kind ?? '?'}]  ${e.detail ?? ''}  — ${countLine(list)}`)
    printIssues(list, args.verbose)
  }
  for (const u of unlisted) console.log(`⚠ WARN  sources/${u} is not in manifest.json (not imported)`)
  const allIssues = [...manifestIssues, ...report.flatMap((e) => e.issues.list)]
  console.log(`\n${report.length} files, ${total} items — ${countLine(allIssues)}`)
  if (!args.verbose && allIssues.some((i) => i.level === 'note')) console.log('(run with --verbose to see notes)')

  if (!ok) {
    console.log('\nErrors found — nothing written. Fix the document or the manifest and run again.')
    return 1
  }
  if (args.dryRun) {
    console.log('\nDry run — nothing written.')
    return 0
  }

  // write + delete stale
  fs.mkdirSync(OUT, { recursive: true })
  let written = 0
  let unchanged = 0
  for (const [name, value] of files) {
    const target = path.join(OUT, name)
    const text = toJson(value)
    if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === text) unchanged++
    else {
      fs.writeFileSync(target, text, 'utf8')
      written++
    }
  }
  const deleted = []
  for (const name of fs.readdirSync(OUT)) {
    if (files.has(name)) continue
    if (GENERATED_RE.test(name)) {
      fs.unlinkSync(path.join(OUT, name))
      deleted.push(name)
    } else console.log(`⚠ WARN  ${path.relative(ROOT, path.join(OUT, name))} is not produced by the importer (left alone)`)
  }
  console.log(`\nWrote ${written} file(s), ${unchanged} unchanged${deleted.length ? `, deleted stale: ${deleted.join(', ')}` : ''} → ${path.relative(ROOT, OUT)}`)
  return 0
}

// ───────────────────────── main ─────────────────────────

try {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 13).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'))
    process.exit(0)
  }
  process.exitCode = args.file ? runSingleFile(args) : runManifest(args)
} catch (e) {
  console.error(`✗ ${e.message}`)
  process.exitCode = 1
}
