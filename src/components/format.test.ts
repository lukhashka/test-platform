import { describe, expect, it } from 'vitest'
import { duration, phraseRanges, plural } from './format'

describe('plural', () => {
  const days = (n: number) => plural(n, 'день', 'дні', 'днів')
  it('follows Ukrainian rules', () => {
    expect([1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map(days)).toEqual([
      'день', 'дні', 'дні', 'днів', 'днів', 'днів', 'днів', 'день', 'дні', 'днів', 'день', 'днів',
    ])
    expect(days(0)).toBe('днів')
  })
})

describe('duration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(duration(42)).toBe('42 с')
    expect(duration(600)).toBe('10 хв')
    expect(duration(3600)).toBe('1 год')
    expect(duration(3600 + 25 * 60)).toBe('1 год 25 хв')
  })
})

describe('phraseRanges', () => {
  it('finds all occurrences case-insensitively and merges overlaps', () => {
    const text = 'Санація — система заходів; санація боржника'
    expect(phraseRanges(text, ['санація'])).toEqual([
      [0, 7],
      [27, 34],
    ])
    expect(phraseRanges('abcdef', ['abc', 'cde', ''])).toEqual([[0, 5]])
    expect(phraseRanges('abc', ['zz'])).toEqual([])
  })
})
