import type { Answer, SessionItem } from '../engine'
import { isNumericGap, toggleId } from '../engine'
import { pickHint } from '../format'
import { GapQuestionView } from './GapQuestionView'
import { MatchQuestionView } from './MatchQuestionView'
import { MultiQuestionView } from './MultiQuestionView'
import { TermQuestionView } from './TermQuestionView'

/** Hint chip for a gap; with hints on, a multi-word answer says how many words. */
function gapHint(item: Extract<SessionItem, { type: 'gap' }>, showHintCount: boolean): string {
  if (isNumericGap(item.question)) return 'Впиши номер'
  if (item.question.exact) return 'Впиши точно, як у джерелі'
  const words = (item.question.answers[0] ?? '').trim().split(/\s+/).length
  if (words < 2) return 'Впиши пропущене слово'
  return showHintCount ? `Впиши пропущені слова · ${words}` : 'Впиши пропущене'
}

/**
 * Prompt and the small hint chip for any session item. `small`: the prompt
 * is only an instruction (gap: the sentence itself is the question).
 */
export function promptOf(item: SessionItem, showHintCount: boolean): { prompt: string; hint?: string; small?: boolean } {
  switch (item.type) {
    case 'multi':
      return { prompt: item.question.prompt, hint: showHintCount ? pickHint(item.question.expectedCount) : undefined }
    case 'match':
      return {
        prompt: item.question.prompt,
        hint: item.question.ordered ? 'Обери пункт для кожного місця в черзі' : 'Знайди пару кожному пункту',
      }
    case 'gap':
      return { prompt: item.question.prompt, hint: gapHint(item, showHintCount), small: true }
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
  /** Enter in a text field (gap): check / next. */
  onSubmit?: () => void
}

/** The answer area of any session item. */
export function ItemBody({ item, answer, revealed, onChange, onSubmit }: Props) {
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
    case 'gap':
      return (
        <GapQuestionView
          question={item.question}
          text={answer.type === 'gap' ? answer.text : ''}
          revealed={revealed}
          onChange={onChange && ((text) => onChange({ type: 'gap', text }))}
          onSubmit={onSubmit}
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
