import { useEffect, useRef, useState } from 'react'
import { generate } from '../engine'
import type { Day, Minutes, PlannerData, Session } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import type { ImportResult } from '../excel'
import {
  addSession, applyImport, approve, isAbsent, loadState, releaseDay, removeSession, resetDemo, saveState, setBlocked, toggleAbsent, unpin,
} from './store'
import type { AppState, DemoName, NewSession } from './store'

/** App state plus its actions, persisted to localStorage on every change. */
export function useAppState() {
  const [state, setState] = useState(loadState)
  useEffect(() => saveState(state), [state])
  // The latest rendered state, for undo buttons created by an earlier render (a toast's).
  const current = useRef(state)
  useEffect(() => {
    current.current = state
  }, [state])

  // The state before and after the last undoable action. Undo only applies while the state is still
  // the one that action produced, so it never throws away a later change.
  const last = useRef<{ before: AppState; after: AppState } | null>(null)
  const undoable = (f: (s: AppState) => AppState) =>
    setState((s) => {
      const next = f(s)
      last.current = { before: s, after: next }
      return next
    })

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
    /** Adds a pinned session and returns it, so the caller can name it. */
    addSession: (n: NewSession): Session => {
      undoable((s) => ({ ...s, week: addSession(s.week, n).week, proposal: null }))
      return addSession(current.current.week, n).session // same id: ids depend only on the week
    },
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
    /** Reverts the last undoable action if nothing has changed since; returns whether it did. */
    undo: () => {
      const l = last.current
      last.current = null
      if (!l || current.current !== l.after) return false
      setState(l.before)
      return true
    },
  }
}
