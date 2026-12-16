#!/usr/bin/env node
// After `vite build`: give every static route its own HTML file, so deep links
// (…/test-platform/hospodarske-pravo/testy-2-riven/trenuvannia) answer 200 on
// GitHub Pages and show a proper <title> / description / og: preview before
// any JavaScript runs. The body stays the SPA shell; React takes over as usual.
//
//   dist/<path>/index.html   for …/<path>/ (and what GitHub Pages redirects …/<path> to)
//   dist/<path>.html         for …/<path>  (served directly, no redirect)
//   dist/404.html            SPA fallback for dynamic routes (/rezultat/<id>) and typos
//
// Pages come from scripts/lib/pages.mjs (same titles as the app's breadcrumbs).
// Env: SITE_ORIGIN (default https://lukhashka.github.io) for og:url / canonical.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listPages } from './lib/pages.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const GENERATED = path.join(ROOT, 'src', 'content', 'generated')
const ORIGIN = (process.env.SITE_ORIGIN ?? 'https://lukhashka.github.io').replace(/\/+$/, '')

function loadContent() {
  const content = { subjects: [], sets: [], glossaries: [], guides: [] }
  for (const name of fs.readdirSync(GENERATED)) {
    if (!name.endsWith('.json')) continue
    const value = JSON.parse(fs.readFileSync(path.join(GENERATED, name), 'utf8'))
    if (name === 'subjects.json') content.subjects = value
    else if (name.startsWith('set.')) content.sets.push(value)
    else if (name.startsWith('glossary.')) content.glossaries.push(value)
    else if (name.startsWith('guide.')) content.guides.push(value)
  }
  return content
}

const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const escText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const unescAttr = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Replace <meta {attr}="{key}" …> or add it before </head>. */
function setMeta(html, attr, key, value) {
  const tag = `<meta ${attr}="${key}" content="${escAttr(value)}" />`
  const re = new RegExp(`<meta\\s+[^>]*${attr}="${reEsc(key)}"[^>]*>`, 'i')
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `  ${tag}\n  </head>`)
}

function setLink(html, rel, href) {
  const tag = `<link rel="${rel}" href="${escAttr(href)}" />`
  const re = new RegExp(`<link\\s+[^>]*rel="${reEsc(rel)}"[^>]*>`, 'i')
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `  ${tag}\n  </head>`)
}

function main() {
  const indexFile = path.join(DIST, 'index.html')
  if (!fs.existsSync(indexFile)) throw new Error('dist/index.html not found — run `vite build` first')
  let template = fs.readFileSync(indexFile, 'utf8')

  // Site base, from the built asset URLs: "/test-platform/assets/index-….js" → "/test-platform/".
  const base = /(?:src|href)="(\/[^"]*?)assets\//.exec(template)?.[1] ?? '/'
  // index.html links some files relatively ("./favicon.svg"); seen from /a/b/ that
  // would mean /a/b/favicon.svg, so make them absolute for every page.
  template = template.replace(/(\s(?:href|src)=")\.\//g, `$1${base}`)
  // Link previews need absolute image URLs.
  template = template.replace(
    /(<meta\s+[^>]*(?:property|name)="(?:og:image|twitter:image)"[^>]*content=")(?:\.\/|\/(?!\/))/gi,
    `$1${ORIGIN}${base}`,
  )
  const defaultDescription = unescAttr(/<meta\s+name="description"\s+content="([^"]*)"/i.exec(template)?.[1] ?? '')

  const pages = listPages(loadContent())
  const seen = new Set()
  let files = 0
  for (const page of pages) {
    if (seen.has(page.path)) throw new Error(`duplicate prerender path ${page.path}`)
    seen.add(page.path)
    const url = `${ORIGIN}${base.replace(/\/$/, '')}${page.path}`
    let html = template.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escText(page.title)}</title>`)
    if (page.description) html = setMeta(html, 'name', 'description', page.description)
    html = setMeta(html, 'property', 'og:title', page.title)
    html = setMeta(html, 'property', 'og:description', page.description ?? defaultDescription)
    html = setMeta(html, 'property', 'og:url', url)
    html = setMeta(html, 'property', 'og:type', 'website')
    html = setMeta(html, 'property', 'og:locale', 'uk_UA')
    html = setLink(html, 'canonical', url)

    if (page.path === '/') {
      fs.writeFileSync(indexFile, html)
      // The same shell answers dynamic routes and unknown URLs (the deploy workflow also copies it).
      fs.writeFileSync(path.join(DIST, '404.html'), html)
      files += 2
      continue
    }
    const rel = page.path.replace(/^\/+/, '')
    if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(rel)) throw new Error(`unexpected page path ${page.path}`)
    const dir = path.join(DIST, ...rel.split('/'))
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html)
    fs.writeFileSync(`${dir}.html`, html)
    files += 2
  }
  console.log(`prerender: ${pages.length} pages → ${files} HTML files in dist/ (base ${base})`)
}

try {
  main()
} catch (e) {
  console.error(`✗ prerender: ${e.message}`)
  process.exitCode = 1
}
