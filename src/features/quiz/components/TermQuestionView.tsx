import type { Term } from '../../../types'
import type { TermDirection } from '../engine'
import { Highlighted } from './Highlighted'
import { Option, type OptionState } from './Option'

interface Props {
  term: Term // the correct answer
  options: Term[]
  direction: TermDirection
  picked: string | null
  revealed: boolean
  onPick?: (termId: string) => void
}

function stateOf(isAnswer: boolean, picked: boolean, revealed: boolean): OptionState {
  if (!revealed) return picked ? 'selected' : 'idle'
  if (isAnswer) return 'ok'
  return picked ? 'bad' : 'dim'
}

/** Single choice among 4 terms (or 4 definitions); reveals the full definition. */
export function TermQuestionView({ term, options, direction, picked, revealed, onPick }: Props) {
  return (
    <>
      <div className="qz-opts" role="radiogroup" aria-label="Варіанти відповіді">
        {options.map((o, i) => (
          <Option
            key={o.id}
            index={i}
            role="radio"
            checked={picked === o.id}
            state={stateOf(o.id === term.id, picked === o.id, revealed)}
            onSelect={onPick && !revealed ? () => onPick(o.id) : undefined}
          >
            {direction === 'def-to-term' ? o.term : o.definition}
          </Option>
        ))}
      </div>
      {revealed && <TermCard term={term} />}
    </>
  )
}

/** Term with its full definition, key phrases highlighted. */
export function TermCard({ term }: { term: Term }) {
  return (
    <div className="qz-termcard">
      <div className="qz-termcard-head">
        <strong>{term.term}</strong>
        <span className="chip chip-muted">{term.section}</span>
      </div>
      <p className="qz-termcard-def">
        <Highlighted text={term.definition} phrases={term.keyPhrases} />
      </p>
    </div>
  )
}
