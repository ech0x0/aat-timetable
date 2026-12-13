// The usual week and the current week side by side. One lens (focus/unfocus) shows either as the
// { data, week, proposal, unplacedReasons } shape the actions and the UI were written for.
import { generate } from '../engine'
import type { Block, Day, PlannerData, Session } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import { isAbsent, releaseDay, toggleAbsent } from './store'
import type { AppState, View } from './store'

/** The state as one week sees it: `view`'s blocks, pauses, week and unplaced reasons (default: the week on screen). */
export function focus(s: AppState, view: View = s.view): AppState {
  if (view === 'usual') return s
  // Until this week is edited, it is the usual week.
  if (!s.current) return s
  const { week, blocks, pauses, unplacedReasons } = s.current
  return { ...s, data: { ...s.data, blocks, pauses }, week, unplacedReasons }
}

/** Puts `f`, a focused state of `view` after an action, back: the week's own parts into place, the rest shared. */
export function unfocus(s: AppState, f: AppState, view: View = s.view): AppState {
  if (view === 'usual') return f
  const { blocks, pauses, ...shared } = f.data
  return {
    ...f,
    data: { ...shared, blocks: s.data.blocks, ...(s.data.pauses && { pauses: s.data.pauses }) },
    week: s.week,
    unplacedReasons: s.unplacedReasons,
    current: { week: f.week, blocks, pauses: pauses ?? [], unplacedReasons: f.unplacedReasons },
  }
}

/** Runs an action written for a single week on `view`'s week; an action that changes nothing changes nothing. */
export function onView(s: AppState, f: (x: AppState) => AppState, view: View = s.view): AppState {
  const x = focus(s, view)
  const y = f(x)
  return y === x ? s : unfocus(s, y, view)
}

/**
 * The week whose absence "Anulează absența" clears, or null when the therapist is not absent there.
 * In the usual view an absence of the usual week itself (older saved states, imports) comes first.
 */
export function absentIn(s: AppState, therapistId: string, day: Day): View | null {
  if (s.view === 'usual' && isAbsent(s.data, therapistId, day)) return 'usual'
  return isAbsent(focus(s, 'current').data, therapistId, day) ? 'current' : null
}

/**
 * A new absence is always for this week: it goes to the current week, which comes on screen. Clearing one
 * clears it where absentIn() finds it; from the usual week it goes from both weeks, with no view switch.
 */
export function markAbsent(s: AppState, therapistId: string, day: Day): AppState {
  if (absentIn(s, therapistId, day) === 'usual') {
    const clear = (x: AppState): AppState =>
      isAbsent(x.data, therapistId, day) ? { ...x, data: toggleAbsent(x.data, therapistId, day) } : x
    const usual = onView(s, clear, 'usual')
    return { ...(s.current ? onView(usual, clear, 'current') : usual), proposal: null }
  }
  return {
    ...onView(s, (x) => ({
      ...x,
      data: toggleAbsent(x.data, therapistId, day),
      // A new absence releases that day's pins, so Generează can move those sessions off the absent day.
      week: isAbsent(x.data, therapistId, day) ? x.week : releaseDay(x.week, therapistId, day),
    }), 'current'),
    view: 'current',
    proposal: null,
  }
}

/** markAbsent for several days of one therapist, as a single change (one undo step). */
export const markAbsentDays = (s: AppState, therapistId: string, days: Day[]): AppState =>
  days.reduce((x, d) => markAbsent(x, therapistId, d), s)

/** Switching weeks drops the open proposal: it was made for the other week. */
export const setView = (s: AppState, view: View): AppState => (s.view === view ? s : { ...s, view, proposal: null })

/** "Revino la săptămâna obișnuită": this week becomes the usual week again. */
export const backToUsual = (s: AppState): AppState => ({ ...s, current: null, proposal: null })

/**
 * Therapists, children, compat and groups are shared, so an edit to them reaches both weeks: sessions of
 * removed children or therapists are pruned, and blocks and pauses of removed therapists dropped.
 */
export function editShared(s: AppState, data: PlannerData): AppState {
  const ids = new Set(data.therapists.map((t) => t.id))
  const apply = (x: AppState): AppState => ({
    ...x,
    data: {
      ...data,
      blocks: x.data.blocks.filter((b) => ids.has(b.therapistId)),
      ...(x.data.pauses && { pauses: x.data.pauses.filter((p) => ids.has(p.therapistId)) }),
    },
    week: pruneWeek(x.week, data),
  })
  const usual = onView(s, apply, 'usual')
  return { ...(s.current ? onView(usual, apply, 'current') : usual), proposal: null }
}

/** Generează (or, with `optimize`, Optimizează) for the week on screen, keeping each child's therapist if so chosen. */
export function propose(s: AppState, optimize = false): AppState {
  const x = focus(s)
  return { ...s, proposal: generate(x.week, x.data, { optimize, keepTherapist: s.keepTherapist }) }
}

const sameSession = (a: Session, b: Session) =>
  a.day === b.day && a.start === b.start && a.end === b.end && a.therapistId === b.therapistId &&
  a.childIds.join() === b.childIds.join() && a.note === b.note && a.pinned === b.pinned

/** How the current week differs from the usual one, or null when it does not. */
export function weekDiff(s: AppState): { absences: { therapistId: string; day: Day }[]; sessions: number; blocks: boolean } | null {
  const c = s.current
  if (!c) return null
  const added = (b: Block) => b.kind === 'absent' && !isAbsent(s.data, b.therapistId, b.day)
  const absences = c.blocks.filter(added).map(({ therapistId, day }) => ({ therapistId, day }))
  // Sessions added, removed, moved or no longer placed, by id.
  const usual = new Map(s.week.sessions.map((x) => [x.id, x]))
  const now = new Map(c.week.sessions.map((x) => [x.id, x]))
  const sessions = new Set([...usual.keys(), ...now.keys()].filter((id) => {
    const a = usual.get(id)
    const b = now.get(id)
    return !a || !b || !sameSession(a, b)
  })).size
  const list = (xs: object[]) => xs.map((x) => JSON.stringify(x)).sort().join()
  // Any other change to red time, fixed or flexible pauses.
  const blocks = list(c.blocks.filter((b) => !added(b))) !== list(s.data.blocks) || list(c.pauses) !== list(s.data.pauses ?? [])
  return absences.length || sessions || blocks ? { absences, sessions, blocks } : null
}
