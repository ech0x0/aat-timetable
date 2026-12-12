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
  // Computed outside a state updater: StrictMode runs updaters twice and keeps one result, so a record
  // made inside one could name a state that was never stored, and undo would always refuse.
  const undoable = (f: (s: AppState) => AppState): UndoRecord => {
    const before = current.current
    const after = f(before)
    current.current = after // a second action before the next render builds on this one
    setState(after)
    return { before, after }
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
      if (current.current !== rec.after) return false
      current.current = rec.before
      setState(rec.before)
      return true
    },
  }
}
