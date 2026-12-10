import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AnswerLog, AttemptConfig, Mode } from '../../types'
import { store } from '../../lib/store'
import { buildAttempt } from './engine'
import { newId } from './lookup'
import { routes } from '../../lib/routes'

/**
 * Global keyboard shortcuts (desktop). Ignored while typing in a field,
 * with modifier keys, and on non-option buttons/links for Enter/Space so
 * their native activation still works.
 */
export function useHotkeys(handler: (e: KeyboardEvent) => void, enabled = true) {
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      const onControl = target?.closest('button, a') && !target.closest('[data-qz-option]')
      if (onControl && (e.key === 'Enter' || e.key === ' ')) return
      ref.current(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}

/** Digit key 1–9 → 0-based index, else -1. */
export const digitIndex = (e: { key: string }) => (/^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1)

/** Current time, re-rendering every `intervalMs` while enabled. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs, enabled])
  return now
}

/** Browser "Leave site?" prompt while `active` (reload / close tab). */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [active])
}

interface SaverOptions {
  mode: Mode
  setId: string | null
  exitTo: string
  /**
   * Answers so far. When given, leaving mid-session (unmount) still saves
   * them as an attempt; omit it where an unfinished run must not count (exam).
   */
  progress?: AnswerLog[]
  /** Session options stored on the attempt. */
  config?: AttemptConfig
}

/**
 * Session clock + "finish" for any mode: saves the attempt and opens its
 * result page; with nothing answered it just leaves to `exitTo`.
 * Saves at most once per session (guarded, also under StrictMode).
 */
export function useAttemptSaver({ mode, setId, exitTo, progress, config }: SaverOptions) {
  const navigate = useNavigate()
  const [startedAt] = useState(() => Date.now())
  const saved = useRef(false)
  const latest = useRef({ mode, setId, startedAt, progress, config })
  useEffect(() => {
    latest.current = { mode, setId, startedAt, progress, config }
  })

  const save = (answers: AnswerLog[], total?: number) => {
    if (saved.current || answers.length === 0) return null
    saved.current = true
    const { mode: m, setId: s, startedAt: t, config: c } = latest.current
    const attempt = buildAttempt({ id: newId(), mode: m, setId: s, startedAt: t, finishedAt: Date.now(), answers, total, config: c })
    store.saveAttempt(attempt)
    return attempt
  }

  // abandoned session (navigated away mid-run): keep what was answered
  useEffect(
    () => () => {
      const answers = latest.current.progress
      if (answers) save(answers)
    },
    [], // unmount only; reads refs
  )

  const finish = (answers: AnswerLog[], total?: number) => {
    const attempt = save(answers, total)
    if (attempt) navigate(routes.attempt(attempt.id), { replace: true })
    else if (!saved.current) navigate(exitTo)
  }
  return { startedAt, finish }
}
