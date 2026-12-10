import type { MultiQuestion } from '../../../types'
import { Option, type OptionState } from './Option'

interface Props {
  question: MultiQuestion
  order: string[] // choice ids in display order
  picked: readonly string[]
  revealed: boolean
  onToggle?: (choiceId: string) => void // omit for read-only
}

function stateOf(correct: boolean, picked: boolean, revealed: boolean): OptionState {
  if (!revealed) return picked ? 'selected' : 'idle'
  if (picked) return correct ? 'ok' : 'bad'
  return correct ? 'missed' : 'dim'
}

/** "Pick all correct" options; after checking shows ok / wrong / missed. */
export function MultiQuestionView({ question, order, picked, revealed, onToggle }: Props) {
  const byId = new Map(question.choices.map((c) => [c.id, c]))
  return (
    <div className="qz-opts" role="group" aria-label="Варіанти відповіді">
      {order.map((id, i) => {
        const choice = byId.get(id)
        if (!choice) return null
        const isPicked = picked.includes(id)
        return (
          <Option
            key={id}
            index={i}
            role="checkbox"
            checked={isPicked}
            state={stateOf(choice.correct, isPicked, revealed)}
            onSelect={onToggle && !revealed ? () => onToggle(id) : undefined}
          >
            {choice.text}
          </Option>
        )
      })}
    </div>
  )
}
