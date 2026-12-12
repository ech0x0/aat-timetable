import { useEffect, useRef, useState } from 'react'
import { generate } from '../engine'
import type { Day, Minutes, PlannerData } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import type { ImportResult } from '../excel'
import {
  addSession, applyImport, approve, isAbsent, loadState, releaseDay, removeSession, resetDemo, saveState, setBlocked, toggleAbsent, unpin,
} from './store'
import type { AppState, DemoName, NewSession } from './store'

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

/** App state plus its actions, persisted to localStorage on every change. */
export function useAppState() {
  const [state, setState] = useState(loadState)
  useEffect(() => saveState(state), [state])
  // The latest rendered state, for undo buttons created by an earlier render (a toast's).
  const current = useRef(state)
  useEffect(() => {
    current.current = state
  }, [state])

  // Each undoable action returns its own record, so a toast can only take back its own action.
  // The record is filled when React runs the updater, before any toast button can be clicked.
  const undoable = (f: (s: AppState) => AppState): UndoRecord => {
    const rec: Partial<UndoRecord> = {}
    setState(recordingUpdater(f, rec))
    return rec as UndoRecord
  }

  return {
    state,
    // Any data edit makes the open proposal stale, so it is dropped.
    // A new absence releases that day's pins, so Generează can move those sessions off the absent day.
    toggleAbsent: (therapistId: string, day: Day) =>
      undoable((s) => ({
        ...s,
        data: toggleAbsent(s.data, therapistId, day),
        week: isAbsent(s.data, therapistId, day) ? s.week : releaseDay(s.week, therapistId, day),
        proposal: null,
      })),
    setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean) =>
      undoable((s) => ({ ...s, data: setBlocked(s.data, therapistId, day, start, end, blocked), proposal: null })),
    addSession: (n: NewSession) => undoable((s) => ({ ...s, week: addSession(s.week, n).week, proposal: null })),
    removeSession: (id: string) => undoable((s) => ({ ...s, week: removeSession(s.week, id), proposal: null })),
    unpin: (id: string) => undoable((s) => ({ ...s, week: unpin(s.week, id), proposal: null })),
    editData: (data: PlannerData) =>
      setState((s) => ({ ...s, data, week: pruneWeek(s.week, data), proposal: null })),
    generate: () => setState((s) => ({ ...s, proposal: generate(s.week, s.data) })),
    approve: () => undoable(approve),
    discard: () => undoable((s) => ({ ...s, proposal: null })),
    importResult: (result: ImportResult) => undoable(() => applyImport(result)),
    resetDemo: (which: DemoName) => undoable(() => resetDemo(which)),
    dismissImportWarnings: () => setState((s) => ({ ...s, importWarnings: [] })),
    /** Reverts the action that made `rec` if nothing has changed since; returns whether it did. */
    undo: (rec: UndoRecord) => {
      if (!rec.after || current.current !== rec.after) return false
      setState(rec.before)
      return true
    },
  }
}
