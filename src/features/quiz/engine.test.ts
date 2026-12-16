import { describe, expect, it } from 'vitest'
import type { CardState, ContentIndex, GapQuestion, MatchQuestion, MultiQuestion, Term, TestSet } from '../../types'
import {
  buildAttempt,
  checkTry,
  orderAndTrim,
  passed,
  requeue,
  scoreOf,
  timeoutLog,
  toQueue,
  buildReviewQueue,
  decodeGap,
  decodeMatch,
  editDistance,
  emptyAnswer,
  encodePicked,
  gapSentence,
  grade,
  gradeGap,
  isAnswered,
  isNumericGap,
  normalizeGap,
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
import { attemptConfigOf, buildQuestionItems, describeConfig, sessionConfigFrom, settingsPatchFrom, sourceCounts } from './session'
import { DEFAULT_SETTINGS } from '../../lib/store'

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
    guides: [],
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

// ── Session options: scoring, retries, timeouts, re-queue ─────

describe('strict vs partial scoring', () => {
  const item = prepareQuestion(multi, 's', { shuffleChoices: false })
  const half = { type: 'multi' as const, picked: ['a'] } // 1 of 2 correct

  it('partial credit keeps the fraction; strict gives 0 unless fully correct', () => {
    expect(toAnswerLog(item, half, 1).score).toBe(0.5)
    expect(toAnswerLog(item, half, 1, undefined, false)).toMatchObject({ score: 0, correct: false })
    expect(toAnswerLog(item, { type: 'multi', picked: ['a', 'c'] }, 1, undefined, false)).toMatchObject({ score: 1, correct: true })
    const g = gradeMulti(multi, ['a'])
    expect(scoreOf(g)).toBe(0.5)
    expect(scoreOf(g, false)).toBe(0)
  })

  it('strict scoring of a match question', () => {
    const m = prepareQuestion(match, 's', { shuffleChoices: false, rng: seededRng(1) })
    const twoOfThree = { type: 'match' as const, links: { p1: 'p1', p2: 'p2', p3: 'p1' } }
    expect(toAnswerLog(m, twoOfThree, 1).score).toBeCloseTo(2 / 3)
    expect(toAnswerLog(m, twoOfThree, 1, undefined, false).score).toBe(0)
  })
})

describe('checkTry (retries)', () => {
  const item = prepareQuestion(multi, 's', { shuffleChoices: false })
  const wrong = { type: 'multi' as const, picked: ['b'] }
  const right = { type: 'multi' as const, picked: ['a', 'c'] }
  const opts = { onWrong: 'retry' as const, retries: 3, partialCredit: true, at: 10 }

  it('a correct first try is done at once', () => {
    const r = checkTry(item, right, null, opts)
    expect(r).toMatchObject({ done: true, first: true, log: { correct: true, score: 1 } })
    expect(r.log.tries).toBeUndefined()
  })

  it('wrong → retry; the result stays the first try, tries are counted', () => {
    const r1 = checkTry(item, wrong, null, opts)
    expect(r1).toMatchObject({ done: false, first: true, log: { correct: false, score: 0, picked: ['b'] } })
    const r2 = checkTry(item, right, r1.log, { ...opts, at: 20, ms: 5000 })
    expect(r2.grade.correct).toBe(true)
    expect(r2).toMatchObject({ done: true, first: false, log: { correct: false, score: 0, picked: ['b'], tries: 2, ms: 5000, at: 10 } })
  })

  it('stops after the allowed number of tries', () => {
    let r = checkTry(item, wrong, null, opts)
    r = checkTry(item, wrong, r.log, opts)
    expect(r.done).toBe(false)
    r = checkTry(item, wrong, r.log, opts)
    expect(r).toMatchObject({ done: true, log: { tries: 3 } })
  })

  it('reveal / on-demand modes finish after one check', () => {
    expect(checkTry(item, wrong, null, { ...opts, onWrong: 'reveal' }).done).toBe(true)
    expect(checkTry(item, wrong, null, { ...opts, onWrong: 'on-demand' }).done).toBe(true)
  })
})

describe('per-question timeout', () => {
  it('logs the item as unanswered and timed out', () => {
    const item = prepareQuestion(multi, 's', { shuffleChoices: false })
    expect(timeoutLog(item, 5, 30_000)).toEqual({ itemId: 'q_m', correct: false, score: 0, at: 5, ms: 30_000, picked: [], timedOut: true })
  })
})

describe('repeat mistakes', () => {
  const a = prepareQuestion(multi, 's', { shuffleChoices: false })
  const b = prepareQuestion(match, 's', { shuffleChoices: false })
  const ok = { itemId: 'x', correct: true, score: 1, at: 1 }
  const bad = { itemId: 'x', correct: false, score: 0, at: 1 }

  it('re-queues a wrong first-round item once, at the end', () => {
    const q = toQueue([a, b])
    const q1 = requeue(q, q[0], bad, true)
    expect(q1.map((e) => [e.item, e.repeat])).toEqual([[a, false], [b, false], [a, true]])
    // the repeat itself going wrong again is not re-queued
    expect(requeue(q1, q1[2], bad, true)).toHaveLength(3)
    // correct answers and the option off: queue unchanged
    expect(requeue(q, q[0], ok, true)).toHaveLength(2)
    expect(requeue(q, q[0], bad, false)).toHaveLength(2)
  })

  it('repeated answers are kept but not counted in total / score', () => {
    const att = buildAttempt({
      id: 'r',
      mode: 'practice',
      setId: 's',
      startedAt: 0,
      finishedAt: 1000,
      answers: [
        { itemId: '1', correct: false, score: 0, at: 1 },
        { itemId: '2', correct: true, score: 1, at: 2 },
        { itemId: '1', correct: true, score: 1, at: 3, repeat: true },
      ],
      config: { repeatMistakes: true },
    })
    expect(att).toMatchObject({ total: 2, correct: 1, score: 0.5, config: { repeatMistakes: true } })
    expect(att.answers).toHaveLength(3)
  })
})

describe('pass threshold', () => {
  it('is null without a threshold, else compares points', () => {
    expect(passed({ score: 0.9 })).toBeNull()
    expect(passed({ score: 0.6, config: { passPercent: 60 } })).toBe(true)
    expect(passed({ score: 0.594, config: { passPercent: 60 } })).toBe(false)
  })
})

describe('orderAndTrim', () => {
  const items = [1, 2, 3, 4, 5, 6]
  it('document order keeps the order of a random subset', () => {
    const out = orderAndTrim(items, 3, false, seededRng(3))
    expect(out).toHaveLength(3)
    expect([...out].sort((x, y) => x - y)).toEqual(out)
    expect(orderAndTrim(items, 0, false)).toEqual(items)
  })
  it('shuffled takes count items', () => {
    expect(orderAndTrim(items, 4, true, seededRng(3))).toHaveLength(4)
    expect([...orderAndTrim(items, 0, true, seededRng(3))].sort()).toEqual(items)
  })
})

describe('session config', () => {
  it('defaults reproduce the original behaviour', () => {
    const c = sessionConfigFrom(DEFAULT_SETTINGS, 'practice')
    expect(c).toMatchObject({
      feedback: 'instant',
      onWrong: 'reveal',
      minutes: 0,
      questionSec: 0,
      count: 0,
      partialCredit: true,
      repeatMistakes: false,
      autoAdvanceMs: 0,
      showHintCount: true,
      vibrate: false,
    })
    expect(sessionConfigFrom(DEFAULT_SETTINGS, 'exam')).toMatchObject({ feedback: 'end', minutes: 20, allowBack: true, passPercent: 0 })
    expect(sessionConfigFrom(DEFAULT_SETTINGS, 'terms')).toMatchObject({ count: 20, showHintCount: false })
  })

  it('old synced settings without the new fields (or with junk) still work', () => {
    const old = { shuffleQuestions: false, examMinutes: 30, feedbackMode: 'weird' } as never
    expect(sessionConfigFrom(old, 'practice')).toMatchObject({ shuffleQuestions: false, feedback: 'instant', onWrong: 'reveal' })
    expect(sessionConfigFrom(old, 'exam').minutes).toBe(30)
  })

  it('remember-as-default writes back only what applies, never source/range', () => {
    const c = { ...sessionConfigFrom(DEFAULT_SETTINGS, 'exam'), count: 20, passPercent: 60, source: 'wrong' as const, rangeFrom: 3 }
    const patch = settingsPatchFrom(c, 'exam')
    expect(patch).toMatchObject({ examQuestionCount: 20, examPassPercent: 60 })
    expect(Object.keys(patch).every((k) => k in DEFAULT_SETTINGS)).toBe(true)
  })

  it('attempt config and its summary', () => {
    const c = { ...sessionConfigFrom(DEFAULT_SETTINGS, 'practice'), showHintCount: false, minutes: 20 }
    const ac = attemptConfigOf(c, 'practice')
    expect(describeConfig(ac, 'practice')).toEqual(['без підказок', '20 хв'])
    expect(describeConfig(undefined, 'practice')).toEqual([])
  })
})

describe('buildQuestionItems', () => {
  const q = (id: string, number: number): MultiQuestion => ({ ...multi, id, number })
  const set: TestSet = { id: 's1', subjectId: 'x', title: 'T', source: 'f', questions: [q('a', 1), q('b', 2), q('c', 3), q('d', 4)] }
  const set2: TestSet = { ...set, id: 's2', questions: [q('e', 1)] }
  const cards = { b: card('b', 's1', { starred: true }), c: card('c', 's1') }
  const base = { ...sessionConfigFrom(DEFAULT_SETTINGS, 'practice'), shuffleQuestions: false }
  const ids = (items: ReturnType<typeof buildQuestionItems>) => items.map((i) => (i.type === 'term' ? i.term.id : i.question.id))

  it('filters by source number range and by starred / wrong / new', () => {
    expect(ids(buildQuestionItems([set], cards, { ...base, rangeFrom: 2, rangeTo: 3 }))).toEqual(['b', 'c'])
    expect(ids(buildQuestionItems([set], cards, { ...base, source: 'starred' }))).toEqual(['b'])
    expect(ids(buildQuestionItems([set], cards, { ...base, source: 'wrong' }))).toEqual(['b', 'c'])
    expect(ids(buildQuestionItems([set], cards, { ...base, source: 'new' }))).toEqual(['a', 'd'])
    expect(sourceCounts([set], cards, base)).toEqual({ all: 4, wrong: 2, new: 2, starred: 1 })
  })

  it('mixes sets and keeps each question tied to its own set', () => {
    const items = buildQuestionItems([set, set2], cards, base)
    expect(ids(items)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(items.map((i) => i.setId)).toEqual(['s1', 's1', 's1', 's1', 's2'])
  })

  it('trims to count; explicit ids are never trimmed', () => {
    expect(buildQuestionItems([set], cards, { ...base, count: 2 })).toHaveLength(2)
    expect(ids(buildQuestionItems([set], cards, { ...base, count: 1 }, ['d', 'a']))).toEqual(['d', 'a'])
  })
})

// ── Gap (fill in the blank) ──────────────────────────────────

const gap = (answers: string[], extra: Partial<GapQuestion> = {}): GapQuestion => ({
  id: 'q_g',
  kind: 'gap',
  number: 7,
  prompt: 'Вставте пропущене слово',
  before: 'Загальна згода у спірних питаннях — це',
  after: '.',
  answers,
  ...extra,
})
const article = gap(['26'], {
  prompt: 'Вставте пропущений номер статті',
  before: 'Стаття',
  after: 'Міжнародного пакту про громадянські та політичні права',
})

describe('gap', () => {
  it('session item, empty answer, answered only when not blank', () => {
    const item = prepareQuestion(article, 's1', { shuffleChoices: true, rng: seededRng(1) })
    expect(item).toEqual({ type: 'gap', setId: 's1', question: article })
    expect(emptyAnswer(item)).toEqual({ type: 'gap', text: '' })
    expect(isAnswered({ type: 'gap', text: '   ' })).toBe(false)
    expect(isAnswered({ type: 'gap', text: ' 26 ' })).toBe(true)
    expect(selectOption(item, emptyAnswer(item), 0)).toBeNull()
  })

  it('normalises case, apostrophes, dashes, quotes and spaces', () => {
    expect(normalizeGap('  «Консенсус». ')).toBe('консенсус')
    expect(normalizeGap("З’явиться")).toBe('зявиться')
    expect(normalizeGap('зʼявиться')).toBe(normalizeGap("з'явиться"))
    expect(normalizeGap('Північно – Атлантичний')).toBe('північно-атлантичний')
    expect(normalizeGap('Венеціанська    комісія')).toBe('венеціанська комісія')
    expect(normalizeGap('OБСЄ')).toBe(normalizeGap('ОБСЄ')) // Latin O typed by mistake
  })

  it('exact gaps (hashes): only trim + case, no folding, digits or typo tolerance', () => {
    const hash = gap(['6e0d7'], { exact: true })
    expect(gradeGap(hash, ' 6E0D7 ')).toMatchObject({ correct: true, expected: '6e0d7' })
    expect(gradeGap(hash, '6e0d7').typo).toBeUndefined()
    expect(gradeGap(hash, '6e0d8').correct).toBe(false) // 1 edit: a typo elsewhere, wrong here
    expect(gradeGap(hash, '6e0d').correct).toBe(false)
    expect(gradeGap(hash, '6е0d7').correct).toBe(false) // Cyrillic е is not folded
    expect(gradeGap(hash, '').correct).toBe(false)
    const digits = gap(['00123'], { exact: true })
    expect(isNumericGap(digits)).toBe(false)
    expect(gradeGap(digits, '123').correct).toBe(false) // no digit extraction / zero stripping
    expect(gradeGap(digits, 'ст. 00123').correct).toBe(false)
    expect(gradeGap(gap(['806577']), 'блок 806577').correct).toBe(true) // not exact: numeric rule still applies
  })

  it('accepts exact answers after normalisation, returns the matched answer', () => {
    const q = gap(['консенсус'])
    expect(gradeGap(q, 'Консенсус')).toMatchObject({ correct: true, score: 1, expected: 'консенсус' })
    expect(gradeGap(q, '"консенсус."').correct).toBe(true)
    expect(gradeGap(q, 'консенсус').typo).toBeUndefined()
    expect(gradeGap(gap(["з'явиться"]), 'з’явиться').correct).toBe(true)
    expect(gradeGap(gap(["з'явиться"]), 'зявиться').correct).toBe(true)
    expect(gradeGap(gap(['ОБСЄ']), 'обсє').correct).toBe(true)
    const alt = gap(['Європейський суд', 'ЄСПЛ'])
    expect(gradeGap(alt, 'єспл')).toMatchObject({ correct: true, expected: 'ЄСПЛ' })
  })

  it('numeric answers compare digits only and never allow typos', () => {
    expect(isNumericGap(article)).toBe(true)
    expect(isNumericGap(gap(['консенсус']))).toBe(false)
    for (const t of ['26', 'ст. 26', '26-й', 'статтею 26', 'Стаття 26.', '026']) {
      expect(gradeGap(article, t).correct, t).toBe(true)
    }
    for (const t of ['126', '25', '62', '2 6', '26 і 27', 'двадцять шість', '']) {
      expect(gradeGap(article, t).correct, t).toBe(false)
    }
    expect(gradeGap(gap(['8']), '9').correct).toBe(false)
    expect(gradeGap(article, '126')).toMatchObject({ correct: false, score: 0, expected: '26' })
  })

  it('tolerates small typos by length, flagged as typo', () => {
    expect(editDistance('консенсус', 'конеснсус')).toBe(1) // transposition
    expect(editDistance('abc', 'abc')).toBe(0)
    expect(gradeGap(gap(['консенсус']), 'конценсус')).toMatchObject({ correct: true, score: 1, typo: true, expected: 'консенсус' })
    expect(gradeGap(gap(['консенсус']), 'конеснсус').typo).toBe(true)
    expect(gradeGap(gap(['консенсус']), 'кансенсас').correct).toBe(false) // 2 edits, length 9
    expect(gradeGap(gap(['Венеціанська комісія']), 'венеціанська комісия')).toMatchObject({ correct: true, typo: true })
    expect(gradeGap(gap(['Венеціанська комісія']), 'венецианська комісия').correct).toBe(true) // 2 edits, length ≥10
    expect(gradeGap(gap(['Венеціанська комісія']), 'вінецианська комісия').correct).toBe(false) // 3 edits
    expect(gradeGap(gap(['ОБСЄ']), 'ОБСС').correct).toBe(false) // short: exact only
    expect(gradeGap(gap(['Безпеки']), 'безпека')).toMatchObject({ correct: true, typo: true })
    expect(gradeGap(gap(['Безпеки']), 'Безпеки').typo).toBeUndefined()
  })

  it('an exact alternative wins over a typo of the canonical answer', () => {
    const q = gap(['Європейський суд', 'Європейський суд з прав людини'])
    expect(gradeGap(q, 'європейський суд з прав людини')).toMatchObject({ correct: true, expected: 'Європейський суд з прав людини' })
    expect(gradeGap(q, 'європейський суд з прав людини').typo).toBeUndefined()
  })

  it('encodes the trimmed text and decodes it back for results', () => {
    const item = prepareQuestion(article, 's1', { shuffleChoices: false })
    expect(encodePicked({ type: 'gap', text: '  ст. 26 ' })).toEqual(['ст. 26'])
    expect(encodePicked({ type: 'gap', text: '  ' })).toEqual([])
    const log = toAnswerLog(item, { type: 'gap', text: 'ст. 26' }, 5, 100, false)
    expect(log).toMatchObject({ itemId: 'q_g', correct: true, score: 1, picked: ['ст. 26'] })
    expect(decodeGap(log.picked)).toBe('ст. 26')
    expect(decodeGap([])).toBe('')
    expect(grade(item, { type: 'gap', text: decodeGap(log.picked) }).correct).toBe(true)
  })

  it('retry mode keeps the first try', () => {
    const item = prepareQuestion(gap(['консенсус']), 's1', { shuffleChoices: false })
    const opts = { onWrong: 'retry' as const, retries: 3, partialCredit: true, at: 1 }
    const first = checkTry(item, { type: 'gap', text: 'компроміс' }, null, opts)
    expect(first.done).toBe(false)
    const second = checkTry(item, { type: 'gap', text: 'консенсус' }, first.log, opts)
    expect(second).toMatchObject({ done: true, first: false, log: { correct: false, picked: ['компроміс'], tries: 2 } })
  })

  it('renders the sentence for lists and titles', () => {
    expect(gapSentence(gap(['консенсус']))).toBe('Загальна згода у спірних питаннях — це ___.')
    expect(gapSentence(article)).toBe('Стаття ___ Міжнародного пакту про громадянські та політичні права')
    expect(gapSentence(gap(['x'], { before: '', after: 'є принципом' }), 'X')).toBe('X є принципом')
  })
})
