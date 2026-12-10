// Small service-worker helpers shared by UpdatePrompt and ErrorBoundary.

/**
 * If a new service worker is installed and waiting, tell it to take over
 * (the generated Workbox worker handles {type: 'SKIP_WAITING'}) and wait
 * briefly until it controls the page. Resolves either way.
 */
export async function activateWaitingWorker(timeoutMs = 1500): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const waiting = reg?.waiting
    if (!waiting) return
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        navigator.serviceWorker.removeEventListener('controllerchange', done)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      navigator.serviceWorker.addEventListener('controllerchange', done)
      waiting.postMessage({ type: 'SKIP_WAITING' })
    })
  } catch {
    // no SW support / private mode: a plain reload is all we can do
  }
}

const RELOAD_KEY = 'tp:new-version-reload-at'

/**
 * After a deploy, an open tab may ask for JS chunks that no longer exist.
 * Reload once (activating a waiting service worker first) to get the new
 * version. Returns false — and does nothing — if offline (that's a network
 * problem, not a new version) or if we already reloaded in the last minute
 * (no reload loops).
 */
export function reloadForNewVersion(): boolean {
  if (!navigator.onLine) return false
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    return false // can't remember that we already tried → don't risk a loop
  }
  void activateWaitingWorker().finally(() => window.location.reload())
  return true
}

/** "Failed to fetch dynamically imported module" & co. (Chrome, Firefox, Safari wording). */
export function isChunkLoadError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading (CSS )?chunk [^ ]+ failed|is not a valid JavaScript MIME type/i.test(
    text,
  )
}
