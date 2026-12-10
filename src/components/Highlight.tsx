import { phraseRanges } from './format'

/** Renders `text` with every phrase wrapped in a soft <mark>. */
export function Highlight({ text, phrases }: { text: string; phrases?: string[] }) {
  const ranges = phrases?.length ? phraseRanges(text, phrases) : []
  if (!ranges.length) return <>{text}</>
  const parts = []
  let pos = 0
  for (const [start, end] of ranges) {
    if (start > pos) parts.push(text.slice(pos, start))
    parts.push(
      <mark key={start} className="ui-mark">
        {text.slice(start, end)}
      </mark>,
    )
    pos = end
  }
  parts.push(text.slice(pos))
  return <>{parts}</>
}
