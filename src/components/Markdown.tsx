import { Fragment, useMemo, type MouseEvent, type ReactNode } from 'react'
import { isExternalUrl, parseMarkdown, tableOfContents, type Block, type Inline } from '../lib/markdown'
import { CopyChip, isCopyable } from './CopyChip'
import './rich.css'

// Renders src/lib/markdown.ts trees as React elements (never raw HTML).

function renderInline(nodes: Inline[], inLink = false): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return <Fragment key={i}>{n.text}</Fragment>
      case 'br':
        return <br key={i} />
      case 'strong':
        return <strong key={i}>{renderInline(n.children, inLink)}</strong>
      case 'em':
        return <em key={i}>{renderInline(n.children, inLink)}</em>
      case 'code':
        return !inLink && isCopyable(n.text) ? <CopyChip key={i} text={n.text} /> : <code key={i}>{n.text}</code>
      case 'image':
        return <img key={i} className="md-img" src={n.src} alt={n.alt} loading="lazy" decoding="async" />
      case 'link': {
        if (inLink) return <Fragment key={i}>{renderInline(n.children, true)}</Fragment> // no nested <a>
        const external = isExternalUrl(n.href)
        return external ? (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">
            {renderInline(n.children, true)}
            <span className="md-ext" aria-label="(відкриється в новій вкладці)">
              ↗
            </span>
          </a>
        ) : (
          <a key={i} href={n.href}>
            {renderInline(n.children, true)}
          </a>
        )
      }
    }
  })
}

/** Smooth in-page jump without a router navigation; keeps the hash for sharing. */
function jumpTo(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const el = document.getElementById(id)
  if (!el) return
  e.preventDefault()
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  window.history.replaceState(window.history.state, '', `#${encodeURIComponent(id)}`)
}

function renderBlocks(blocks: Block[], tight = false): ReactNode[] {
  return blocks.map((b, i) => {
    switch (b.type) {
      case 'heading': {
        const H = `h${Math.min(4, b.level + 1)}` as 'h2' | 'h3' | 'h4' // the page title is the <h1>
        return (
          <H key={i} id={b.id} className={`md-h md-h${b.level}`}>
            {renderInline(b.children)}
          </H>
        )
      }
      case 'paragraph': {
        const only = b.children.length === 1 ? b.children[0] : null
        if (only?.type === 'image') {
          return (
            <figure key={i} className="md-figure">
              {renderInline(b.children)}
              {only.alt && <figcaption>{only.alt}</figcaption>}
            </figure>
          )
        }
        return tight ? <Fragment key={i}>{renderInline(b.children)}</Fragment> : <p key={i}>{renderInline(b.children)}</p>
      }
      case 'code':
        return (
          <pre key={i} className="md-pre" tabIndex={0}>
            <code>{b.text}</code>
          </pre>
        )
      case 'hr':
        return <hr key={i} className="md-hr" />
      case 'quote':
        return (
          <aside key={i} className="md-note">
            <span className="md-note-title">💡 Порада</span>
            {renderBlocks(b.children)}
          </aside>
        )
      case 'list': {
        const items = b.items.map((item, j) => {
          // a single paragraph (+ maybe a nested list) renders without <p> margins
          const isTight = item.length <= 2 && item[0]?.type === 'paragraph' && item.slice(1).every((x) => x.type === 'list')
          return <li key={j}>{renderBlocks(item, isTight)}</li>
        })
        return b.ordered ? (
          <ol key={i} className="md-list" start={b.start !== 1 ? b.start : undefined}>
            {items}
          </ol>
        ) : (
          <ul key={i} className="md-list">
            {items}
          </ul>
        )
      }
      case 'table':
        return (
          <div key={i} className="md-table-wrap" tabIndex={0} role="region" aria-label="Таблиця">
            <table className="md-table">
              <thead>
                <tr>
                  {b.head.map((cell, c) => (
                    <th key={c} style={b.align[c] ? { textAlign: b.align[c]! } : undefined}>
                      {renderInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => (
                      <td key={c} style={b.align[c] ? { textAlign: b.align[c]! } : undefined}>
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
    }
  })
}

interface Props {
  source: string
  /** A "Зміст" box with links to the ## headings (when there are at least 2). */
  toc?: boolean
  /** Smaller variant for short texts (set intro, explanation). */
  compact?: boolean
  className?: string
  /** Drop a leading "# heading" (the page already shows its own title). */
  skipTitle?: boolean
}

/** Safe Markdown → React (see src/lib/markdown.ts for the supported subset). */
export function Markdown({ source, toc, compact, className, skipTitle }: Props) {
  const blocks = useMemo(() => {
    const all = parseMarkdown(source)
    const first = all[0]
    return skipTitle && first?.type === 'heading' && first.level === 1 ? all.slice(1) : all
  }, [source, skipTitle])
  const contents = toc ? tableOfContents(blocks) : []
  const cls = ['md', compact ? 'md-compact' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <div className={cls}>
      {contents.length >= 2 && (
        <nav className="md-toc" aria-label="Зміст">
          <span className="md-toc-title">Зміст</span>
          <ul>
            {contents.map((c) => (
              <li key={c.id}>
                <a href={`#${encodeURIComponent(c.id)}`} onClick={(e) => jumpTo(e, c.id)}>
                  {c.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {renderBlocks(blocks)}
    </div>
  )
}
