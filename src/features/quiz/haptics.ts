// Vibration feedback on phones. navigator.vibrate is missing on iOS Safari
// and in some browsers: then this silently does nothing.

export type Buzz = 'ok' | 'bad' | 'tick'

const PATTERNS: Record<Buzz, number | number[]> = { ok: 25, bad: [40, 60, 40], tick: 15 }

export function buzz(kind: Buzz, enabled: boolean) {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(PATTERNS[kind])
  } catch {
    // not allowed (e.g. no user gesture yet): ignore
  }
}
