import { useEffect, useState } from 'react'
import { generate } from '../engine'
import type { Day, Minutes, PlannerData } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import type { ImportResult } from '../excel'
import { applyImport, approve, loadState, resetDemo, saveState, toggleAbsent, toggleSlot } from './store'
import type { DemoName } from './store'

/** App state plus its actions, persisted to localStorage on every change. */
export function useAppState() {
  const [state, setState] = useState(loadState)
  useEffect(() => saveState(state), [state])

  return {
    state,
    // Any data edit makes the open proposal stale, so it is dropped.
    toggleAbsent: (therapistId: string, day: Day) =>
      setState((s) => ({ ...s, data: toggleAbsent(s.data, therapistId, day), proposal: null })),
    toggleSlot: (therapistId: string, day: Day, start: Minutes) =>
      setState((s) => ({ ...s, data: toggleSlot(s.data, therapistId, day, start), proposal: null })),
    editData: (data: PlannerData) =>
      setState((s) => ({ ...s, data, week: pruneWeek(s.week, data), proposal: null })),
    generate: () => setState((s) => ({ ...s, proposal: generate(s.week, s.data) })),
    approve: () => setState(approve),
    discard: () => setState((s) => ({ ...s, proposal: null })),
    importResult: (result: ImportResult) => setState(applyImport(result)),
    resetDemo: (which: DemoName) => setState(resetDemo(which)),
    dismissImportWarnings: () => setState((s) => ({ ...s, importWarnings: [] })),
  }
}
