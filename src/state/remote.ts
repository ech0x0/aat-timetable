// The shared copy of the state on the app's own server (server/index.mjs). Without that server
// (npm run dev, plain static hosting) the app keeps working from localStorage alone.

/** Relative, so it works when the app is served from a subfolder. */
const API = 'api/state'

/**
 * Where saving stands: `local` no server (this browser only), `synced` saved for everyone, `offline`
 * the server did not answer (saved here, retried on the next change), `conflict` someone else saved
 * first, `unreadable` the server's copy failed the shape check (left untouched).
 */
export type SyncStatus = 'loading' | 'local' | 'synced' | 'offline' | 'conflict' | 'unreadable'

export type Loaded = { version: number; state: unknown } | 'none' | 'offline'

export async function fetchRemote(): Promise<Loaded> {
  try {
    const r = await fetch(API, { cache: 'no-store' })
    // A static host answers 404, or index.html for any path: there is no server to share with.
    if (r.status === 404 || !r.headers.get('content-type')?.includes('application/json')) return 'none'
    if (!r.ok) return 'offline'
    const body = (await r.json()) as { version?: unknown; state?: unknown }
    return Number.isInteger(body.version) ? { version: body.version as number, state: body.state } : 'offline'
  } catch {
    return 'offline'
  }
}

export type Put = (version: number, state: unknown) => Promise<number | 'conflict' | 'offline'>

/** Saves `state` over `version`; the new version, or why it was not saved. */
export const putRemote: Put = async (version, state) => {
  try {
    const r = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version, state }) })
    if (r.status === 409) return 'conflict'
    if (!r.ok) return 'offline'
    return ((await r.json()) as { version: number }).version
  } catch {
    return 'offline'
  }
}

/**
 * Sends states one at a time, newest last: a change made while a save is in flight waits for it,
 * so this browser never conflicts with itself. After a conflict it stops until the page reloads.
 */
export function remoteSaver(put: Put, onStatus: (s: SyncStatus) => void) {
  let version = 0
  let synced: unknown
  let latest: unknown
  let running = false
  let stopped = false

  async function run() {
    running = true
    while (latest !== undefined && !stopped) {
      const state = latest
      latest = undefined
      const r = await put(version, state)
      if (r === 'conflict') {
        stopped = true
        onStatus('conflict')
      } else if (r === 'offline') {
        latest ??= state // retried with the next change
        onStatus('offline')
        break
      } else {
        ;[version, synced] = [r, state]
        onStatus('synced')
      }
    }
    running = false
  }

  return {
    /** The server's copy as loaded: saving it back would only bump the version. */
    loaded(v: number, state: unknown) {
      ;[version, synced] = [v, state]
    },
    save(state: unknown) {
      if (state === synced || stopped) return
      latest = state
      if (!running) void run()
    },
  }
}
