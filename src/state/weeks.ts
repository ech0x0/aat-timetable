// The usual week and the current week side by side. One lens (focus/unfocus) shows either as the
// { data, week, proposal, unplacedReasons } shape the actions and the UI were written for.
import { balanceWeek, generate } from '../engine'
import type { Block, ChildAbsence, Day, PlannerData, Session } from '../model/types'
import { pruneWeek } from '../ui/editors/edits'
import { isAbsent, releaseDay, toggleAbsent } from './store'
import { allAccepted } from './approval'
import type { AppState, View, Who } from './store'

/** The state as one week sees it: `view`'s blocks, child absences, week and unplaced reasons (default: the week on screen). */
export function focus(s: AppState, view: View = s.view): AppState {
  if (view === 'usual') return s
  // Until this week is edited, it is the usual week.
  if (!s.current) return s
  const { week, blocks, childAbsences, unplacedReasons } = s.current
  return { ...s, data: { ...s.data, blocks, childAbsences }, week, unplacedReasons }
}

/** Puts `f`, a focused state of `view` after an action, back: the week's own parts into place, the rest shared. */
export function unfocus(s: AppState, f: AppState, view: View = s.view): AppState {
  if (view === 'usual') return f
  const { blocks, childAbsences, ...shared } = f.data
  return {
    ...f,
    data: { ...shared, blocks: s.data.blocks, ...(s.data.childAbsences && { childAbsences: s.data.childAbsences }) },
    week: s.week,
    unplacedReasons: s.unplacedReasons,
    current: { week: f.week, blocks, childAbsences: childAbsences ?? [], unplacedReasons: f.unplacedReasons },
  }
}

/** Runs an action written for a single week on `view`'s week; an action that changes nothing changes nothing. */
export function onView(s: AppState, f: (x: AppState) => AppState, view: View = s.view): AppState {
  const x = focus(s, view)
  const y = f(x)
  return y === x ? s : unfocus(s, y, view)
}

/**
 * The week whose absence "Anulează absența" clears, or null when the therapist or child is not absent there.
 * In the usual view an absence of the usual week itself (older saved states, imports) comes first.
 */
export function absentIn(s: AppState, who: string | Who, day: Day): View | null {
  if (s.view === 'usual' && isAbsent(s.data, who, day)) return 'usual'
  return isAbsent(focus(s, 'current').data, who, day) ? 'current' : null
}

/**
 * A new absence is always for this week: it goes to the current week, which comes on screen. Clearing one
 * clears it where absentIn() finds it; from the usual week it goes from both weeks, with no view switch.
 */
export function markAbsent(s: AppState, who: string | Who, day: Day): AppState {
  if (absentIn(s, who, day) === 'usual') {
    const clear = (x: AppState): AppState =>
      isAbsent(x.data, who, day) ? { ...x, data: toggleAbsent(x.data, who, day) } : x
    const usual = onView(s, clear, 'usual')
    return { ...(s.current ? onView(usual, clear, 'current') : usual), proposal: null }
  }
  return {
    ...onView(s, (x) => ({
      ...x,
      data: toggleAbsent(x.data, who, day),
      // A new absence releases that day's pins, so Generează can move those sessions off the absent day.
      week: isAbsent(x.data, who, day) ? x.week : releaseDay(x.week, who, day),
    }), 'current'),
    view: 'current',
    proposal: null,
  }
}

/** markAbsent for several days of one therapist or child, as a single change (one undo step). */
export const markAbsentDays = (s: AppState, who: string | Who, days: Day[]): AppState =>
  days.reduce((x, d) => markAbsent(x, who, d), s)

/** Switching weeks drops the open proposal: it was made for the other week. */
export const setView = (s: AppState, view: View): AppState => (s.view === view ? s : { ...s, view, proposal: null })

/** "Revino la săptămâna obișnuită": this week becomes the usual week again. */
export const backToUsual = (s: AppState): AppState => ({ ...s, current: null, proposal: null })

/**
 * Therapists, children, compat and groups are shared, so an edit to them reaches both weeks: sessions of
 * removed children or therapists are pruned, and blocks of removed therapists and absences of removed children dropped.
 */
export function editShared(s: AppState, data: PlannerData): AppState {
  const ids = new Set(data.therapists.map((t) => t.id))
  const kids = new Set(data.children.map((c) => c.id))
  const apply = (x: AppState): AppState => ({
    ...x,
    data: {
      ...data,
      // Each week keeps its own blocks and child absences, whatever week `data` was edited in.
      blocks: x.data.blocks.filter((b) => ids.has(b.therapistId)),
      childAbsences: (x.data.childAbsences ?? []).filter((a) => kids.has(a.childId)),
    },
    week: pruneWeek(x.week, data),
  })
  const usual = onView(s, apply, 'usual')
  return { ...(s.current ? onView(usual, apply, 'current') : usual), proposal: null }
}

/** Generează (or, with `optimize`, Optimizează) for the week on screen, keeping each child's therapist if so chosen. */
export function propose(s: AppState, optimize = false): AppState {
  const x = focus(s)
  const proposal = generate(x.week, x.data, { optimize, keepTherapist: s.keepTherapist })
  // After Optimizează every changed child starts ticked; Generează stays all or nothing.
  return { ...s, proposal, accepted: optimize ? allAccepted({ ...x, proposal }) : null, proposalKind: optimize ? 'optimize' : 'generate' }
}

/**
 * Echilibrează for the week on screen: approved per child like Optimizează, every changed child ticked.
 * When it changes no child's sessions there is nothing to approve: `s` comes back unchanged (no proposal, no undo step).
 */
export function proposeBalance(s: AppState): AppState {
  const x = focus(s)
  const proposal = balanceWeek(x.week, x.data)
  const accepted = allAccepted({ ...x, proposal })
  return accepted.length ? { ...s, proposal, accepted, proposalKind: 'balance' } : s
}

const sameSession = (a: Session, b: Session) =>
  a.day === b.day && a.start === b.start && a.end === b.end && a.therapistId === b.therapistId &&
  a.childIds.join() === b.childIds.join() && a.note === b.note && a.pinned === b.pinned

/** How the current week differs from the usual one, or null when it does not. */
export function weekDiff(s: AppState): { absences: (Who & { day: Day })[]; sessions: number; blocks: boolean } | null {
  const c = s.current
  if (!c) return null
  const added = (b: Block) => b.kind === 'absent' && !isAbsent(s.data, b.therapistId, b.day)
  const childAdded = (a: ChildAbsence) => !isAbsent(s.data, { childId: a.childId }, a.day)
  const absences: (Who & { day: Day })[] = [
    ...c.blocks.filter(added).map(({ therapistId, day }) => ({ therapistId, day })),
    ...c.childAbsences.filter(childAdded).map(({ childId, day }) => ({ childId, day })),
  ]
  // Sessions added, removed, moved or no longer placed, by id.
  const usual = new Map(s.week.sessions.map((x) => [x.id, x]))
  const now = new Map(c.week.sessions.map((x) => [x.id, x]))
  const sessions = new Set([...usual.keys(), ...now.keys()].filter((id) => {
    const a = usual.get(id)
    const b = now.get(id)
    return !a || !b || !sameSession(a, b)
  })).size
  const list = (xs: object[]) => xs.map((x) => JSON.stringify(x)).sort().join()
  // Any other change to red time or pauses, or a usual-week child absence cleared this week.
  const blocks = list(c.blocks.filter((b) => !added(b))) !== list(s.data.blocks) ||
    (s.data.childAbsences ?? []).some((a) => !isAbsent(focus(s, 'current').data, { childId: a.childId }, a.day))
  return absences.length || sessions || blocks ? { absences, sessions, blocks } : null
}
