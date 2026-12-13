// Undo and redo: the app state plus the steps that led to it, in memory only.
import type { AppState } from './store'

/** How many steps Anulează can go back. */
export const HISTORY_LIMIT = 50

/** One undoable change: the state before and after it, and what it was, for the buttons' titles ("absența lui L. marți"). */
export interface Step {
  before: AppState
  after: AppState
  label: string
}

/** The state on screen, the steps Anulează takes back (newest last) and the ones Refă puts back (next first). */
export interface History {
  state: AppState
  past: Step[]
  future: Step[]
}

/** A history with nothing to undo or redo: on load, and when a newer state arrives from the shared server. */
export const startHistory = (state: AppState): History => ({ state, past: [], future: [] })

/** `after` as a new step; a change that changes nothing is no step. Clears the redo steps. */
export function commit(h: History, after: AppState, label: string): History {
  if (after === h.state) return h
  return { state: after, past: [...h.past, { before: h.state, after, label }].slice(-HISTORY_LIMIT), future: [] }
}

/** A change that is not a step (a preference, dismissing warnings): the steps stay. */
export const replace = (h: History, state: AppState): History => (state === h.state ? h : { ...h, state })

// "Păstrează terapeutul copilului" is a preference, not data: undo and redo leave it as it is now.
const keepPreference = (s: AppState, now: AppState): AppState =>
  s.keepTherapist === now.keepTherapist ? s : { ...s, keepTherapist: now.keepTherapist }

export function undo(h: History): History {
  const step = h.past.at(-1)
  if (!step) return h
  return { state: keepPreference(step.before, h.state), past: h.past.slice(0, -1), future: [step, ...h.future] }
}

export function redo(h: History): History {
  const step = h.future[0]
  if (!step) return h
  return { state: keepPreference(step.after, h.state), past: [...h.past, step], future: h.future.slice(1) }
}

/**
 * Undoes `step` only while it is still the newest step, so a toast's Anulează never takes back another
 * action; null once a newer step was made, the step was undone, or the history was cleared.
 */
export const undoStep = (h: History, step: Step): History | null => (h.past.at(-1) === step ? undo(h) : null)
