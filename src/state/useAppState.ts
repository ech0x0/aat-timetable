import { useEffect, useRef, useState } from 'react'
import type { Day, Minutes, PlannerData, Session } from '../model/types'
import type { ImportResult } from '../excel'
import {
  addSession, applyImport, approve, checkState, loadState, placeAnyway, removeSession, resetDemo, saveState, setBlocked, togglePause, unpin,
} from './store'
import { backToUsual, editShared, markAbsent, markAbsentDays, onView, propose, setView } from './weeks'
import { fetchRemote, putRemote, remoteSaver } from './remote'
import type { SyncStatus } from './remote'
import type { AppState, DemoName, NewSession, View } from './store'

/** What an undoable action changed: undo() puts `before` back only while the state is still `after`. */
export interface UndoRecord {
  before: AppState
  after: AppState
}

/**
 * The state updater of an undoable action, filling `rec` as it runs. React runs updaters on the
 * latest queued state (which may be newer than the last render) and, in StrictMode, twice: it
 * recomputes only for a different input, so `rec` always names the states React stores.
 */
export function recordingUpdater(f: (s: AppState) => AppState, rec: Partial<UndoRecord>) {
  return (s: AppState): AppState => {
    if (rec.before !== s || !rec.after) {
      rec.before = s
      rec.after = f(s)
    }
    return rec.after
  }
}

/**
 * App state plus its actions, saved to localStorage on every change and, when the app's server is
 * there, to the shared copy every browser loads.
 */
export function useAppState() {
  const [state, setState] = useState(loadState)
  const [sync, setSync] = useState<SyncStatus>('loading')
  const [remote] = useState(() => remoteSaver(putRemote, setSync))
  // Set once the server's copy is loaded (or seeded from this browser); until then nothing is sent.
  const shared = useRef(false)
  useEffect(() => {
    saveState(state)
    if (shared.current) remote.save(state)
  }, [state, remote])
  // The latest rendered state, for undo buttons created by an earlier render (a toast's).
  const current = useRef(state)
  useEffect(() => {
    current.current = state
  }, [state])

  // The server's copy replaces this browser's; an empty server is seeded from it.
  // shortcut: an edit made in the moment before the server answers is replaced; fine while loading takes ms.
  useEffect(() => {
    let live = true
    void fetchRemote().then((r) => {
      if (!live) return
      if (r === 'none' || r === 'offline') return setSync(r === 'none' ? 'local' : 'offline')
      shared.current = true
      if (r.state === null) return remote.save(current.current)
      const loaded = checkState(r.state)
      if (!loaded) {
        shared.current = false // never overwrite a copy we cannot read
        return setSync('unreadable')
      }
      remote.loaded(r.version, loaded)
      setState(loaded)
      setSync('synced')
    })
    return () => {
      live = false
    }
  }, [remote])

  // Each undoable action returns its own record, so a toast can only take back its own action.
  // The record is filled when React runs the updater, before any toast button can be clicked.
  const undoable = (f: (s: AppState) => AppState): UndoRecord => {
    const rec: Partial<UndoRecord> = {}
    setState(recordingUpdater(f, rec))
    return rec as UndoRecord
  }

  // Week actions run on the week on screen (see weeks.ts). Any edit makes the open proposal stale, so it is dropped.
  const onScreen = (f: (s: AppState) => AppState) => undoable((s) => onView(s, f))

  return {
    state,
    sync,
    toggleAbsent: (therapistId: string, day: Day) => undoable((s) => markAbsent(s, therapistId, day)),
    toggleAbsentDays: (therapistId: string, days: Day[]) => undoable((s) => markAbsentDays(s, therapistId, days)),
    setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind?: 'roșu' | 'pauză') =>
      onScreen((s) => ({ ...s, data: setBlocked(s.data, therapistId, day, start, end, blocked, kind), proposal: null })),
    togglePause: (therapistId: string, day: Day) =>
      onScreen((s) => ({ ...s, data: togglePause(s.data, therapistId, day), proposal: null })),
    addSession: (n: NewSession) => onScreen((s) => ({ ...s, week: addSession(s.week, n).week, proposal: null })),
    removeSession: (id: string) => onScreen((s) => ({ ...s, week: removeSession(s.week, id), proposal: null })),
    unpin: (id: string) => onScreen((s) => ({ ...s, week: unpin(s.week, id), proposal: null })),
    // Keeps the open proposal: it is patched to show the placed session as kept.
    placeAnyway: (id: string, at: Session) => onScreen((s) => placeAnyway(s, id, at)),
    editData: (data: PlannerData) => setState((s) => editShared(s, data)),
    // Generează repairs only what broke; Optimizează may improve the whole week.
    generate: () => setState((s) => propose(s)),
    optimize: () => setState((s) => propose(s, true)),
    setKeepTherapist: (keepTherapist: boolean) => setState((s) => ({ ...s, keepTherapist })),
    approve: () => onScreen(approve),
    discard: () => undoable((s) => ({ ...s, proposal: null })),
    setView: (view: View) => undoable((s) => setView(s, view)),
    backToUsual: () => undoable(backToUsual),
    // A preference, not data: loading other data keeps it.
    importResult: (result: ImportResult) => undoable((s) => ({ ...applyImport(result), keepTherapist: s.keepTherapist })),
    resetDemo: (which: DemoName) => undoable((s) => ({ ...resetDemo(which), keepTherapist: s.keepTherapist })),
    dismissImportWarnings: () => setState((s) => ({ ...s, importWarnings: [] })),
    /** Reverts the action that made `rec` if nothing has changed since; returns whether it did. */
    undo: (rec: UndoRecord) => {
      if (!rec.after || current.current !== rec.after) return false
      setState(rec.before)
      return true
    },
  }
}
