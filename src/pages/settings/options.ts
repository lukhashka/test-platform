export type Option<T> = { value: T; label: string }

/** Fixed choices plus the current value, if it came from elsewhere (import, older version). */
export function numberOptions(values: number[], current: number, label: (n: number) => string): Option<number>[] {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b)
  return all.map((value) => ({ value, label: label(value) }))
}
