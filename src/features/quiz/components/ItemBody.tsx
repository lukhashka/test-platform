import type { Answer, SessionItem } from '../engine'
import { toggleId } from '../engine'
import { pickHint } from '../format'
import { MatchQuestionView } from './MatchQuestionView'
import { MultiQuestionView } from './MultiQuestionView'
import { TermQuestionView } from './TermQuestionView'

/** Prompt and the small hint chip for any session item. */
export function promptOf(item: SessionItem, showHintCount: boolean): { prompt: string; hint?: string } {
  switch (item.type) {
    case 'multi':
      return { prompt: item.question.prompt, hint: showHintCount ? pickHint(item.question.expectedCount) : undefined }
    case 'match':
      return {
        prompt: item.question.prompt,
        hint: item.question.ordered ? 'Обери пункт для кожного місця в черзі' : 'Знайди пару кожному пункту',
      }
    case 'term':
      return item.direction === 'def-to-term'
        ? { prompt: item.term.definition, hint: 'Який це термін?' }
        : { prompt: item.term.term, hint: 'Обери визначення' }
  }
}

interface Props {
  item: SessionItem
  answer: Answer
  revealed: boolean
  onChange?: (answer: Answer) => void // omit for read-only
}

/** The answer area of any session item. */
export function ItemBody({ item, answer, revealed, onChange }: Props) {
  switch (item.type) {
    case 'multi': {
      const picked = answer.type === 'multi' ? answer.picked : []
      return (
        <MultiQuestionView
          question={item.question}
          order={item.order}
          picked={picked}
          revealed={revealed}
          onToggle={onChange && ((id) => onChange({ type: 'multi', picked: toggleId(picked, id) }))}
        />
      )
    }
    case 'match':
      return (
        <MatchQuestionView
          question={item.question}
          rightOptions={item.rightOptions}
          links={answer.type === 'match' ? answer.links : {}}
          revealed={revealed}
          onChange={onChange && ((links) => onChange({ type: 'match', links }))}
        />
      )
    case 'term':
      return (
        <TermQuestionView
          term={item.term}
          options={item.options}
          direction={item.direction}
          picked={answer.type === 'term' ? answer.picked : null}
          revealed={revealed}
          onPick={onChange && ((id) => onChange({ type: 'term', picked: id }))}
        />
      )
  }
}
