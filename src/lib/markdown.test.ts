import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Markdown } from '../components/Markdown'
import { COPYABLE_RE, isCopyable } from '../components/CopyChip'
import { inlineText, parseInline, parseMarkdown, safeUrl, tableOfContents } from './markdown'

const html = (source: string, props: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(Markdown, { source, ...props }))

describe('markdown: inline', () => {
  it('bold, italic, code, escapes', () => {
    expect(parseInline('**жирно** і *курсив* та `код`')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'жирно' }] },
      { type: 'text', text: ' і ' },
      { type: 'em', children: [{ type: 'text', text: 'курсив' }] },
      { type: 'text', text: ' та ' },
      { type: 'code', text: 'код' },
    ])
    expect(parseInline('\\*не курсив\\*')).toEqual([{ type: 'text', text: '*не курсив*' }])
    expect(parseInline('2 * 3 * 4')).toEqual([{ type: 'text', text: '2 * 3 * 4' }])
    expect(parseInline('snake_case_name')).toEqual([{ type: 'text', text: 'snake_case_name' }])
    expect(inlineText(parseInline('*a **b** c*'))).toBe('a b c')
    expect(parseInline('*a **b** c*')[0]).toMatchObject({ type: 'em' })
    expect(parseInline('`**not bold**`')).toEqual([{ type: 'code', text: '**not bold**' }])
  })

  it('links, images, bare URLs; unsafe URLs keep only the text', () => {
    expect(parseInline('[оглядач](https://mempool.space/tx/ab)')).toEqual([
      { type: 'link', href: 'https://mempool.space/tx/ab', children: [{ type: 'text', text: 'оглядач' }] },
    ])
    expect(parseInline('![схема](https://x.org/a.png "Title")')).toEqual([{ type: 'image', src: 'https://x.org/a.png', alt: 'схема' }])
    expect(parseInline('див. https://blockstream.info/tx/abc.')).toEqual([
      { type: 'text', text: 'див. ' },
      { type: 'link', href: 'https://blockstream.info/tx/abc', children: [{ type: 'text', text: 'https://blockstream.info/tx/abc' }] },
      { type: 'text', text: '.' },
    ])
    expect(parseInline('[клік](javascript:alert(1))')).toEqual([{ type: 'text', text: 'клік' }])
    expect(safeUrl('data:text/html,x')).toBeNull()
    expect(safeUrl('//evil.example')).toBeNull()
    expect(safeUrl('#krok-1')).toBe('#krok-1')
    expect(safeUrl('mailto:a@b.c')).toBe('mailto:a@b.c')
  })

  it('soft and hard line breaks', () => {
    expect(parseInline('a\nb')).toEqual([{ type: 'text', text: 'a b' }])
    expect(parseInline('a  \nb')).toEqual([{ type: 'text', text: 'a' }, { type: 'br' }, { type: 'text', text: 'b' }])
    expect(parseInline('a\\\nb')).toEqual([{ type: 'text', text: 'a' }, { type: 'br' }, { type: 'text', text: 'b' }])
  })
})

describe('markdown: blocks', () => {
  const DOC = [
    '# Як шукати',
    '',
    'Вступ.',
    '## Крок 1: адреса',
    '1. Відкрий сайт',
    '2. Встав адресу',
    '   - підпункт',
    '   - ще один',
    '',
    '3. Натисни Enter',
    '',
    '> Порада: перевір **два** символи',
    'лінива строка',
    '',
    '```text',
    '# not a heading',
    '  indented',
    '```',
    '',
    '## Крок 1: адреса',
    '| Поле | Значення |',
    '|:-----|-----:|',
    '| Hash | `a\\|b` |',
    '| Сума |',
    '',
    '---',
    '- один',
    '- два',
  ].join('\n')
  const blocks = parseMarkdown(DOC)

  it('produces the expected block sequence', () => {
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'heading', 'list', 'quote', 'code', 'heading', 'table', 'hr', 'list'])
  })

  it('headings get unique ids; ## headings form the table of contents', () => {
    expect(tableOfContents(blocks)).toEqual([
      { id: 'крок-1-адреса', text: 'Крок 1: адреса' },
      { id: 'крок-1-адреса-2', text: 'Крок 1: адреса' },
    ])
  })

  it('ordered list with a nested list and a blank line between items', () => {
    const list = blocks[3]
    expect(list).toMatchObject({ type: 'list', ordered: true, start: 1 })
    if (list.type !== 'list') throw new Error()
    expect(list.items).toHaveLength(3)
    expect(list.items[1].map((b) => b.type)).toEqual(['paragraph', 'list'])
    const nested = list.items[1][1]
    expect(nested).toMatchObject({ type: 'list', ordered: false })
    if (nested.type === 'list') expect(nested.items.map((it) => (it[0].type === 'paragraph' ? inlineText(it[0].children) : ''))).toEqual(['підпункт', 'ще один'])
  })

  it('quote with a lazy line, fenced code kept verbatim', () => {
    expect(blocks[4]).toMatchObject({ type: 'quote', children: [{ type: 'paragraph' }] })
    expect(blocks[5]).toEqual({ type: 'code', lang: 'text', text: '# not a heading\n  indented' })
  })

  it('table: alignment, escaped pipe, short rows padded', () => {
    const t = blocks[7]
    if (t.type !== 'table') throw new Error()
    expect(t.align).toEqual(['left', 'right'])
    expect(t.rows[0][1]).toEqual([{ type: 'code', text: 'a|b' }])
    expect(t.rows[1]).toHaveLength(2)
    expect(t.rows[1][1]).toEqual([])
  })

  it('"#tag" is not a heading; *** is a rule', () => {
    expect(parseMarkdown('#tag text').map((b) => b.type)).toEqual(['paragraph'])
    expect(parseMarkdown('***').map((b) => b.type)).toEqual(['hr'])
  })
})

describe('markdown: rendering', () => {
  it('never renders raw HTML', () => {
    const out = html('<img src=x onerror=alert(1)> **<b>x</b>**')
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(out).toContain('<strong>&lt;b&gt;x&lt;/b&gt;</strong>')
  })

  it('external links open in a new tab with ↗; internal ones do not', () => {
    const out = html('[a](https://x.org) [b](#krok)')
    expect(out).toContain('<a href="https://x.org" target="_blank" rel="noopener noreferrer">a<span class="md-ext"')
    expect(out).toContain('<a href="#krok">b</a>')
  })

  it('blockquote is a «Порада» note, tables scroll, code blocks are <pre>', () => {
    const out = html('> текст\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\nx\n```')
    expect(out).toContain('<aside class="md-note"><span class="md-note-title">💡 Порада</span><p>текст</p></aside>')
    expect(out).toContain('<div class="md-table-wrap"')
    expect(out).toContain('<pre class="md-pre" tabindex="0"><code>x</code></pre>')
  })

  it('table of contents for 2+ ## headings; skipTitle drops a duplicate # title', () => {
    const out = html('# Інструкція\n\n## Один\n\n## Два', { toc: true, skipTitle: true })
    expect(out).toContain('<nav class="md-toc" aria-label="Зміст">')
    expect(out).toContain('href="#%D0%BE%D0%B4%D0%B8%D0%BD"')
    expect(out).not.toContain('Інструкція</h2>')
    expect(html('## Один', { toc: true })).not.toContain('md-toc')
  })

  it('long hashes and addresses in inline code become copy chips; short code stays code', () => {
    const tx = 'a'.repeat(64)
    const out = html(`Хеш \`${tx}\` і \`npm\``)
    expect(out).toContain(`<span role="button" tabindex="0" class="rt-copy"`)
    expect(out).toContain(`<code>${tx}</code>`)
    expect(out).toContain('<code>npm</code>')
  })
})

describe('copyable values', () => {
  const find = (s: string) => [...s.matchAll(COPYABLE_RE)].map((m) => m[0])
  it('finds bitcoin addresses and 64-hex hashes', () => {
    const bech = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
    const legacy = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'
    const p2sh = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'
    const hash = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b'
    expect(find(`Адреса ${bech}, стара ${legacy} і ${p2sh}; tx ${hash}.`)).toEqual([bech, legacy, p2sh, hash])
    expect(find('Стаття 26 від 2024 року, блок 806577')).toEqual([])
    expect(isCopyable(hash)).toBe(true)
    expect(isCopyable('short')).toBe(false)
  })
})
