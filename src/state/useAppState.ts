import { useEffect, useRef, useState } from 'react'
import { generate } from '../engine'
import type { Day, Minutes, PlannerData } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import type { ImportResult } from '../excel'
import { applyImport, approve, loadState, resetDemo, saveState, toggleAbsent, toggleSlot } from './store'
import type { AppState, DemoName } from './store'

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
    toggleAbsent: (therapistId: string, day: Day) =>
      undoable((s) => ({ ...s, data: toggleAbsent(s.data, therapistId, day), proposal: null })),
    toggleSlot: (therapistId: string, day: Day, start: Minutes) =>
      setState((s) => ({ ...s, data: toggleSlot(s.data, therapistId, day, start), proposal: null })),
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
