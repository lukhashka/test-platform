import { describe, expect, it } from 'vitest'
import type { CardState, ContentIndex, MatchQuestion, MultiQuestion, Term } from '../../types'
import {
  buildAttempt,
  buildReviewQueue,
  decodeMatch,
  encodePicked,
  gradeMatch,
  gradeMulti,
  highlightParts,
  nearDuplicate,
  nextDueAt,
  pickDistractors,
  pickExamQuestions,
  prepareQuestion,
  rightOptionsOf,
  seededRng,
  selectOption,
  selectQuestions,
  shuffle,
  toAnswerLog,
  toPoints,
} from './engine'

const multi: MultiQuestion = {
  id: 'q_m',
  kind: 'multi',
  number: 1,
  prompt: 'Ознаками підприємництва є',
  expectedCount: 2,
  choices: [
    { id: 'a', text: 'Самостійність', correct: true },
    { id: 'b', text: 'Імперативність', correct: false },
    { id: 'c', text: 'Систематичність', correct: true },
    { id: 'd', text: 'Безоплатність', correct: false },
  ],
}

const match: MatchQuestion = {
  id: 'q_x',
  kind: 'match',
  number: 2,
  prompt: 'Встановіть відповідність',
  ordered: false,
  pairs: [
    { id: 'p1', left: 'санація', right: 'оздоровлення боржника' },
    { id: 'p2', left: 'банкрутство', right: 'нездатність боржника' },
    { id: 'p3', left: 'мирова угода', right: 'домовленість сторін' },
  ],
  distractors: ['нагляд за майном'],
}

const term = (id: string, t: string, section: string, definition = `визначення ${id}`): Term => ({
  id,
  term: t,
  definition,
  section,
})

function card(itemId: string, setId: string, patch: Partial<CardState> = {}): CardState {
  return { itemId, setId, box: 1, due: 0, seen: 1, correct: 0, wrong: 1, lastAt: 0, updatedAt: 0, ...patch }
}

describe('shuffle', () => {
  it('is a deterministic permutation with a seed and does not mutate input', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8]
    const a = shuffle(input, seededRng(42))
    const b = shuffle(input, seededRng(42))
    expect(a).toEqual(b)
    expect([...a].sort()).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('pickExamQuestions takes a random subset or all', () => {
    const qs = Array.from({ length: 23 }, (_, i) => i)
    expect(pickExamQuestions(qs, 10, seededRng(1))).toHaveLength(10)
    expect(new Set(pickExamQuestions(qs, 0, seededRng(1)))).toEqual(new Set(qs))
    expect(pickExamQuestions(qs, 50, seededRng(1))).toHaveLength(23)
  })
})

describe('prepareQuestion', () => {
  it('keeps multi order unless shuffleChoices', () => {
    const item = prepareQuestion(multi, 's', { shuffleChoices: false })
    expect(item.type === 'multi' && item.order).toEqual(['a', 'b', 'c', 'd'])
  })

  it('always offers every right option for match', () => {
    const item = prepareQuestion(match, 's', { shuffleChoices: false, rng: seededRng(3) })
    if (item.type !== 'match') throw new Error('expected match')
    expect(item.rightOptions.map((o) => o.key).sort()).toEqual(['d0', 'p1', 'p2', 'p3'])
  })
})

describe('selectOption', () => {
  it('toggles multi choices by display index and ignores out-of-range', () => {
    const item = prepareQuestion(multi, 's', { shuffleChoices: false })
    const once = selectOption(item, { type: 'multi', picked: [] }, 2)
    expect(once).toEqual({ type: 'multi', picked: ['c'] })
    expect(selectOption(item, once!, 2)).toEqual({ type: 'multi', picked: [] })
    expect(selectOption(item, { type: 'multi', picked: [] }, 8)).toBeNull()
  })
})

describe('gradeMulti', () => {
  it('is fully correct only for the exact correct set', () => {
    expect(gradeMulti(multi, ['a', 'c'])).toMatchObject({ correct: true, score: 1, hits: 2, of: 2, extra: 0 })
    expect(gradeMulti(multi, ['c', 'a'])).toMatchObject({ correct: true })
  })

  it('gives partial credit and penalises wrong picks', () => {
    expect(gradeMulti(multi, ['a'])).toMatchObject({ correct: false, score: 0.5, hits: 1 })
    expect(gradeMulti(multi, ['a', 'c', 'b'])).toMatchObject({ correct: false, score: 0.5, extra: 1 })
    expect(gradeMulti(multi, ['a', 'b'])).toMatchObject({ correct: false, score: 0 })
  })

  it('never goes below zero', () => {
    expect(gradeMulti(multi, ['b', 'd']).score).toBe(0)
    expect(gradeMulti(multi, []).score).toBe(0)
  })
})

describe('gradeMatch', () => {
  it('scores matched pairs over all pairs', () => {
    expect(gradeMatch(match, { p1: 'p1', p2: 'p2', p3: 'p3' })).toMatchObject({ correct: true, score: 1 })
    const partial = gradeMatch(match, { p1: 'p1', p2: 'd0' })
    expect(partial).toMatchObject({ correct: false, hits: 1, of: 3 })
    expect(partial.score).toBeCloseTo(1 / 3)
  })

  it('accepts an identical right text from another pair', () => {
    const dup: MatchQuestion = {
      ...match,
      pairs: [
        { id: 'p1', left: 'A', right: 'same' },
        { id: 'p2', left: 'B', right: 'same' },
      ],
    }
    expect(gradeMatch(dup, { p1: 'p2', p2: 'p1' }).correct).toBe(true)
  })
})

describe('picked encoding', () => {
  it('round-trips match links', () => {
    const picked = encodePicked({ type: 'match', links: { p1: 'p2', p3: 'd0' } })
    expect(picked).toEqual(['p1=p2', 'p3=d0'])
    expect(decodeMatch(picked)).toEqual({ p1: 'p2', p3: 'd0' })
  })

  it('encodes multi and term answers as ids', () => {
    expect(encodePicked({ type: 'multi', picked: ['a', 'c'] })).toEqual(['a', 'c'])
    expect(encodePicked({ type: 'term', picked: 't1' })).toEqual(['t1'])
    expect(encodePicked({ type: 'term', picked: null })).toEqual([])
  })

  it('stable right options: pairs then distractors', () => {
    expect(rightOptionsOf(match).map((o) => o.key)).toEqual(['p1', 'p2', 'p3', 'd0'])
  })

  it('toAnswerLog grades and encodes', () => {
    const item = prepareQuestion(multi, 's', { shuffleChoices: false })
    expect(toAnswerLog(item, { type: 'multi', picked: ['a'] }, 5, 100)).toEqual({
      itemId: 'q_m',
      correct: false,
      score: 0.5,
      at: 5,
      ms: 100,
      picked: ['a'],
    })
  })
})

describe('buildAttempt', () => {
  it('averages over total, counting missing answers as zero', () => {
    const a = buildAttempt({
      id: 'x',
      mode: 'exam',
      setId: 's',
      startedAt: 0,
      finishedAt: 61_400,
      total: 4,
      answers: [
        { itemId: '1', correct: true, score: 1, at: 1 },
        { itemId: '2', correct: false, score: 0.5, at: 2 },
      ],
    })
    expect(a).toMatchObject({ total: 4, correct: 1, score: 0.375, durationSec: 61 })
    expect(toPoints(a.score)).toBe(38)
  })
})

describe('selectQuestions', () => {
  const qs = [multi, match, { ...multi, id: 'q_new' }]
  const cards = {
    q_m: card('q_m', 's', { wrong: 2, box: 1 }),
    q_x: card('q_x', 's', { wrong: 1, box: 4 }), // mastered since
  }

  it('filters wrong (struggling) and new', () => {
    expect(selectQuestions(qs, cards, { only: 'wrong' }).map((q) => q.id)).toEqual(['q_m'])
    expect(selectQuestions(qs, cards, { only: 'new' }).map((q) => q.id)).toEqual(['q_new'])
  })

  it('keeps ids order and drops unknown ids', () => {
    expect(selectQuestions(qs, cards, { ids: ['q_new', 'gone', 'q_m'] }).map((q) => q.id)).toEqual(['q_new', 'q_m'])
  })
})

describe('review queue', () => {
  const content: ContentIndex = {
    subjects: [],
    sets: [{ id: 's', subjectId: 'x', title: 'T', source: '', questions: [multi, match] }],
    glossaries: [
      {
        id: 'g',
        subjectId: 'x',
        title: 'G',
        source: '',
        sections: ['A'],
        terms: [term('t1', 'Санація', 'A'), term('t2', 'Банкрутство', 'A')],
      },
    ],
  }
  const now = 1_000_000
  const cards: Record<string, CardState> = {
    q_m: card('q_m', 's', { due: now - 10 }),
    t1: card('t1', 'g', { due: now - 500 }),
    q_x: card('q_x', 's', { due: now + 1000, box: 2, wrong: 3 }), // struggling, not due
    t2: card('t2', 'g', { due: now + 50, box: 3, wrong: 0 }), // fine, not due
    gone: card('gone', 's', { due: 0 }), // no longer in content
  }

  it('puts due first (most overdue first), then struggling', () => {
    expect(buildReviewQueue(content, cards, { now }).map((r) => r.itemId)).toEqual(['t1', 'q_m', 'q_x'])
  })

  it('filters by set and caps the size', () => {
    expect(buildReviewQueue(content, cards, { now, setId: 's' }).map((r) => r.itemId)).toEqual(['q_m', 'q_x'])
    expect(buildReviewQueue(content, cards, { now, limit: 1 })).toEqual([{ itemId: 't1', setId: 'g', kind: 'term' }])
  })

  it('finds the next due time', () => {
    expect(nextDueAt(content, cards, 'g')).toBe(now - 500)
    expect(nextDueAt(content, {}, 'g')).toBeNull()
  })
})

describe('terms', () => {
  it('detects near-duplicates', () => {
    expect(nearDuplicate(term('1', 'Санація', 'A'), term('2', 'санація боржника', 'A'))).toBe(true)
    expect(nearDuplicate(term('1', 'Господарський договір', 'A'), term('2', 'Господарські договори', 'A'))).toBe(true)
    expect(nearDuplicate(term('1', 'Банк', 'A'), term('2', 'Банкрутство', 'A'))).toBe(false)
    expect(nearDuplicate(term('1', 'Ліцензія', 'A'), term('2', 'Патент', 'A'))).toBe(false)
  })

  it('prefers distractors from the same section and skips near-duplicates', () => {
    const target = term('t0', 'Санація', 'A')
    const pool = [
      target,
      term('t1', 'Санація боржника', 'A'),
      term('t2', 'Ліквідація', 'A'),
      term('t3', 'Мирова угода', 'A'),
      term('t4', 'Ліцензія', 'B'),
      term('t5', 'Патент', 'B'),
      term('t6', 'Франчайзинг', 'B'),
    ]
    for (let seed = 0; seed < 20; seed++) {
      const ids = pickDistractors(target, pool, 3, seededRng(seed)).map((t) => t.id)
      expect(ids).toHaveLength(3)
      expect(ids).toContain('t2')
      expect(ids).toContain('t3')
      expect(ids).not.toContain('t1')
      expect(ids).not.toContain('t0')
    }
  })

  it('highlights key phrases case-insensitively and merges overlaps', () => {
    expect(highlightParts('Система заходів з оздоровлення', ['система заходів', 'заходів з'])).toEqual([
      { text: 'Система заходів з', key: true },
      { text: ' оздоровлення', key: false },
    ])
    expect(highlightParts('abc', [])).toEqual([{ text: 'abc', key: false }])
  })

  it('marks only the first whole-word occurrence of a phrase', () => {
    expect(highlightParts('50 або 500, ще 50', ['50'])).toEqual([
      { text: '50', key: true },
      { text: ' або 500, ще 50', key: false },
    ])
    expect(highlightParts('протидії, дії', ['дії'])).toEqual([
      { text: 'протидії, ', key: false },
      { text: 'дії', key: true },
    ])
    expect(highlightParts('підприємство', ['приєм'])).toEqual([{ text: 'підприємство', key: false }])
  })
})
