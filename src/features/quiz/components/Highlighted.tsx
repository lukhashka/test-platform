import { highlightParts } from '../engine'

/** Text with key phrases (underlined in the source) marked. */
export function Highlighted({ text, phrases }: { text: string; phrases?: string[] }) {
  return (
    <>
      {highlightParts(text, phrases).map((part, i) =>
        part.key ? (
          <mark key={i} className="qz-key">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  )
}
