import { useEffect, useRef, useState } from 'react'
import type { Day, Minutes, PlannerData, Session } from '../model/types'
import type { ImportResult } from '../excel'
import {
  addSession, applyImport, approve, checkState, loadState, moveAnyway, placeAnyway, removeSession, resetDemo, saveState, setBlocked, unpin,
} from './store'
import { backToUsual, editShared, markAbsent, markAbsentDays, onView, propose, proposeBalance, setView } from './weeks'
import { fetchRemote, putRemote, remoteSaver } from './remote'
import type { SyncStatus } from './remote'
import type { AppState, DemoName, NewSession, View, Who } from './store'
import { commit, redo, replace, startHistory, undo, undoStep } from './history'
import type { History } from './history'
import type { GapFix } from '../engine/gaps'
import { labels } from './labels'
import { setAccepted, setAllAccepted } from './approval'

/** What an undoable action changed: the history before and after it (the same when it changed nothing). */
export interface UndoRecord {
  before: History
  after: History
}

/**
 * The state updater of an undoable action, filling `rec` as it runs. React runs updaters on the
 * latest queued state (which may be newer than the last render) and, in StrictMode, twice: it
 * recomputes only for a different input, so `rec` always names the states React stores.
 */
export function recordingUpdater<T>(f: (s: T) => T, rec: Partial<{ before: T; after: T }>) {
  return (s: T): T => {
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
  const [history, setHistory] = useState(() => startHistory(loadState()))
  const state = history.state
  const [sync, setSync] = useState<SyncStatus>('loading')
  const [remote] = useState(() => remoteSaver(putRemote, setSync))
  // Set once the server's copy is loaded (or seeded from this browser); until then nothing is sent.
  const shared = useRef(false)
  useEffect(() => {
    saveState(state)
    if (shared.current) remote.save(state)
  }, [state, remote])
  // The latest rendered history, for undo buttons created by an earlier render (a toast's).
  const current = useRef(history)
  useEffect(() => {
    current.current = history
  }, [history])

  // The server's copy replaces this browser's, and clears the history; an empty server is seeded from it.
  // shortcut: an edit made in the moment before the server answers is replaced; fine while loading takes ms.
  useEffect(() => {
    let live = true
    void fetchRemote().then((r) => {
      if (!live) return
      if (r === 'none' || r === 'offline') return setSync(r === 'none' ? 'local' : 'offline')
      shared.current = true
      if (r.state === null) return remote.save(current.current.state)
      const loaded = checkState(r.state)
      if (!loaded) {
        shared.current = false // never overwrite a copy we cannot read
        return setSync('unreadable')
      }
      remote.loaded(r.version, loaded)
      setHistory(startHistory(loaded))
      setSync('synced')
    })
    return () => {
      live = false
    }
  }, [remote])

  // Each undoable action is one history step and returns its own record, so a toast can only take back its own step.
  // The record is filled when React runs the updater, before any toast button can be clicked.
  // `label` names the step from the state before it, for the titles of Anulează and Refă.
  const undoable = (label: string | ((s: AppState) => string), f: (s: AppState) => AppState): UndoRecord => {
    const rec: Partial<UndoRecord> = {}
    setHistory(recordingUpdater((h: History) => commit(h, f(h.state), typeof label === 'string' ? label : label(h.state)), rec))
    return rec as UndoRecord
  }
  // Not a step: undo and redo leave it alone.
  const outside = (f: (s: AppState) => AppState) => setHistory((h) => replace(h, f(h.state)))

  // Week actions run on the week on screen (see weeks.ts). Any edit makes the open proposal stale, so it is dropped.
  const onScreen = (label: string | ((s: AppState) => string), f: (s: AppState) => AppState) =>
    undoable(label, (s) => onView(s, f))

  return {
    state,
    sync,
    /** The titles' names of the step Anulează would take back and the one Refă would put back, or null. */
    undoLabel: history.past.at(-1)?.label ?? null,
    redoLabel: history.future[0]?.label ?? null,
    undo: () => setHistory(undo),
    redo: () => setHistory(redo),
    toggleAbsent: (who: Who, day: Day) => undoable((s) => labels.absence(s, who, [day]), (s) => markAbsent(s, who, day)),
    toggleAbsentDays: (who: Who, days: Day[]) => undoable((s) => labels.absence(s, who, days), (s) => markAbsentDays(s, who, days)),
    setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind: 'roșu' | 'pauză' = 'roșu') =>
      onScreen(
        (s) => labels.block(s, therapistId, day, start, end, blocked, kind),
        (s) => ({ ...s, data: setBlocked(s.data, therapistId, day, start, end, blocked, kind), proposal: null }),
      ),
    addSession: (n: NewSession) => onScreen((s) => labels.addSession(s, n), (s) => ({ ...s, week: addSession(s.week, n).week, proposal: null })),
    removeSession: (id: string) => onScreen((s) => labels.removeSession(s, id), (s) => ({ ...s, week: removeSession(s.week, id), proposal: null })),
    unpin: (id: string) => onScreen((s) => labels.unpin(s, id), (s) => ({ ...s, week: unpin(s.week, id), proposal: null })),
    // Keeps the open proposal: it is patched to show the placed session as kept.
    placeAnyway: (id: string, at: Session) => onScreen((s) => labels.placeAnyway(s, at), (s) => placeAnyway(s, id, at)),
    moveAnyway: (fix: GapFix) => onScreen((s) => labels.moveAnyway(s, fix.childId, fix.day), (s) => moveAnyway(s, fix.moves)),
    editData: (data: PlannerData) => undoable(labels.editData, (s) => editShared(s, data)),
    // Generează repairs only what broke; Optimizează may improve the whole week.
    generate: () => undoable(labels.generate, (s) => propose(s)),
    optimize: () => undoable(labels.optimize, (s) => propose(s, true)),
    /** Echilibrează; null when it found nothing to change (then there is no proposal and no step). */
    balance: (): UndoRecord | null => {
      // Worked out here, not in the updater, so the caller learns at once whether to say why nothing changed.
      const base = current.current.state
      const next = proposeBalance(base)
      if (next === base) return null
      return undoable(labels.balance, (s) => (s === base ? next : proposeBalance(s)))
    },
    setKeepTherapist: (keepTherapist: boolean) => outside((s) => ({ ...s, keepTherapist })),
    approve: () => onScreen(labels.approve, approve),
    // Ticking a child changes what Aprobă applies, not the week: not a step of its own.
    setAccepted: (childId: string, on: boolean) => outside((s) => onView(s, (x) => setAccepted(x, childId, on))),
    setAllAccepted: (on: boolean) => outside((s) => onView(s, (x) => setAllAccepted(x, on))),
    discard: () => undoable(labels.discard, (s) => ({ ...s, proposal: null })),
    setView: (view: View) => undoable(labels.setView(view), (s) => setView(s, view)),
    backToUsual: () => undoable(labels.backToUsual, backToUsual),
    // A preference, not data: loading other data keeps it.
    importResult: (result: ImportResult) =>
      undoable(labels.importResult, (s) => ({ ...applyImport(result), keepTherapist: s.keepTherapist })),
    resetDemo: (which: DemoName) => undoable(labels.resetDemo(which), (s) => ({ ...resetDemo(which), keepTherapist: s.keepTherapist })),
    dismissImportWarnings: () => outside((s) => ({ ...s, importWarnings: [] })),
    /**
     * Takes back the step that made `rec` while it is still the newest one (an action that changed nothing
     * needs no undoing); returns whether it could.
     */
    undoRecord: (rec: UndoRecord) => {
      if (!rec.after) return false
      if (rec.after === rec.before) return true
      const step = rec.after.past.at(-1)!
      if (!undoStep(current.current, step)) return false
      setHistory((h) => undoStep(h, step) ?? h)
      return true
    },
  }
}
