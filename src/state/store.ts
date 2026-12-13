import { DAY_END, DAY_START, PAUSE_MINUTES } from '../model/constants'
import { placedSessions, unpinned } from '../model/session'
import { demoData, demoWeek } from '../model/demo'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import type { Block, Day, Minutes, Pause, PlannerData, Proposal, ProposalItem, ReasonCode, Session, Week } from '../model/types'
import type { ImportResult } from '../excel'
import { isSession, shapeError } from '../excel/shape'
import { uniqueId } from '../excel/util'
import { CODE_ORDER } from '../engine/validate'
import { unneededPauses } from '../engine/pauses'

/** Which week is on screen: the usual week (repeated every week) or this week. */
export type View = 'usual' | 'current'

/** This week's own parts: its sessions, blocks and pauses. Therapists, children, compat and groups are shared. */
export interface CurrentWeek {
  week: Week
  blocks: Block[]
  pauses: Pause[]
  unplacedReasons: Record<string, ReasonCode[]>
}

export interface AppState {
  /** The usual week's data (its blocks and pauses; the rest is shared with the current week). */
  data: PlannerData
  /** The usual week. */
  week: Week
  /** The open proposal, for the week on screen. */
  proposal: Proposal | null
  /** Last reasons for each session in the usual `week.unplaced`, by session id. */
  unplacedReasons: Record<string, ReasonCode[]>
  /** Messages from the last Excel import, shown until the user dismisses them. */
  importWarnings: string[]
  view: View
  /** This week, or null while it is the usual week unchanged. */
  current: CurrentWeek | null
  /** "Păstrează terapeutul copilului": Optimizează never hands a session to another therapist. */
  keepTherapist: boolean
}

const KEY = 'aat-orar-v1'

export const initialState = (): AppState => ({
  data: demoData, week: demoWeek, proposal: null, unplacedReasons: {}, importWarnings: [], view: 'usual', current: null, keepTherapist: true,
})

/** Which built-in dataset to load: the AAT demo sheet (3 therapists, 10 children) or the larger invented one. */
export type DemoName = 'mic' | 'mare'

export const resetDemo = (which: DemoName): AppState =>
  which === 'mare' ? { ...initialState(), data: demoLargeData, week: demoLargeWeek } : initialState()

/** Shown once when the stored state could not be read. */
export const CORRUPT_WARNING =
  'Datele salvate în acest browser erau deteriorate și nu au putut fi încărcate; s-a încărcat orarul demonstrativ.'

const isCodes = (x: unknown) => Array.isArray(x) && x.every((c) => CODE_ORDER.includes(c))
const isReasons = (x: unknown) =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every(isCodes)
const isItem = (x: unknown) => {
  const i = x as Partial<Record<keyof ProposalItem, unknown>> | null
  return !!i && typeof i === 'object' && isSession(i.session) && ['kept', 'moved', 'uncovered'].includes(i.status as string) &&
    (i.from === undefined || isSession(i.from)) && isCodes(i.reasons)
}

/**
 * A saved state (from localStorage or the server) checked part by part, or null if it has the wrong shape.
 * It may come from an older build or a manual edit; fields that older builds did not store get their defaults.
 */
export function checkState(x: unknown): AppState | null {
  const s = x as Record<string, unknown> | null
  const proposal = s?.proposal ?? null
  const unplacedReasons = s?.unplacedReasons ?? {}
  const importWarnings = s?.importWarnings ?? []
  // Saved before the current week existed: the usual week only.
  const view = s?.view ?? 'usual'
  const c = (s?.current ?? null) as Record<string, unknown> | null
  const keepTherapist = s?.keepTherapist ?? true
  const current = c && { week: c.week, blocks: c.blocks, pauses: c.pauses ?? [], unplacedReasons: c.unplacedReasons ?? {} }
  if (
    s && typeof s === 'object' && !shapeError(s.data, s.week) &&
    (proposal === null || (Array.isArray(proposal) && proposal.every(isItem))) &&
    isReasons(unplacedReasons) &&
    Array.isArray(importWarnings) && importWarnings.every((w) => typeof w === 'string') &&
    (view === 'usual' || view === 'current') &&
    typeof keepTherapist === 'boolean' &&
    (c === null || (typeof c === 'object' && !!current && !shapeError({ ...(s.data as object), blocks: current.blocks, pauses: current.pauses }, current.week) &&
      isReasons(current.unplacedReasons)))
  ) {
    return { data: s.data, week: s.week, proposal, unplacedReasons, importWarnings, view, current, keepTherapist } as AppState
  }
  return null
}

/** Stored state, or the demo when there is none; a stored state of the wrong shape gives the demo plus a warning. */
export function loadState(): AppState {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
    if (!raw) return initialState()
    const s = checkState(JSON.parse(raw))
    if (s) return s
  } catch {
    if (!raw) return initialState() // localStorage itself is unavailable
  }
  return { ...initialState(), importWarnings: [CORRUPT_WARNING] }
}

export function saveState(state: AppState): void {
  localStorage.setItem(KEY, JSON.stringify(state))
}

export function clearState(): void {
  localStorage.removeItem(KEY)
}

export const isAbsent = (data: PlannerData, therapistId: string, day: Day) =>
  data.blocks.some((b) => b.therapistId === therapistId && b.day === day && b.kind === 'absent')

/** Marks a therapist absent for the whole day, or removes the absence if already set. */
export function toggleAbsent(data: PlannerData, therapistId: string, day: Day): PlannerData {
  const blocks = isAbsent(data, therapistId, day)
    ? data.blocks.filter((b) => !(b.therapistId === therapistId && b.day === day && b.kind === 'absent'))
    : [...data.blocks, { therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' as const }]
  return { ...data, blocks }
}

/**
 * Clears `start..end` from the therapist's blocks of `kind` that day (red time or fixed pauses, splitting a
 * longer block), then, when `blocked`, adds one block of that kind over the range. Other kinds are left alone.
 */
export function setBlocked(
  data: PlannerData, therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind: 'roșu' | 'pauză' = 'roșu',
): PlannerData {
  const hit = (b: PlannerData['blocks'][number]) =>
    b.therapistId === therapistId && b.day === day && b.kind === kind && b.start < end && start < b.end
  const blocks = data.blocks.flatMap((b) =>
    hit(b) ? [{ ...b, end: start }, { ...b, start: end }].filter((x) => x.end > x.start) : [b],
  )
  if (blocked) blocks.push({ therapistId, day, start, end, kind })
  return { ...data, blocks }
}

export const hasPause = (data: PlannerData, therapistId: string, day: Day) =>
  (data.pauses ?? []).some((p) => p.therapistId === therapistId && p.day === day)

/** Adds a flexible PAUSE_MINUTES pause for the therapist that day (the generator picks its time), or removes it. */
export function togglePause(data: PlannerData, therapistId: string, day: Day): PlannerData {
  const pauses = data.pauses ?? []
  return {
    ...data,
    pauses: hasPause(data, therapistId, day)
      ? pauses.filter((p) => !(p.therapistId === therapistId && p.day === day))
      : [...pauses, { therapistId, day, minutes: PAUSE_MINUTES }],
  }
}

/** What the coordinator picks for a session placed by hand. */
export type NewSession = Pick<Session, 'day' | 'start' | 'end' | 'therapistId' | 'childIds'>

/** Adds a session placed by hand: pinned, under an id no session or unplaced session uses. */
export function addSession(week: Week, s: NewSession): { week: Week; session: Session } {
  const taken = new Set([...week.sessions, ...(week.unplaced ?? [])].map((x) => x.id))
  const session: Session = { id: uniqueId('m', taken, 'm'), day: s.day, start: s.start, end: s.end, therapistId: s.therapistId, childIds: s.childIds, pinned: true }
  return { week: { ...week, sessions: [...week.sessions, session] }, session }
}

export const removeSession = (week: Week, id: string): Week => ({
  ...week,
  sessions: week.sessions.filter((s) => s.id !== id),
  ...(week.unplaced && { unplaced: week.unplaced.filter((s) => s.id !== id) }),
})

/** The session stays where it is but the generator may move it again. */
export const unpin = (week: Week, id: string): Week => ({
  ...week,
  sessions: week.sessions.map((s) => (s.id === id ? unpinned(s) : s)),
})

/** Releases the therapist's pinned sessions on a day (used when the day becomes an absence). */
export function releaseDay(week: Week, therapistId: string, day: Day): Week {
  const hit = (s: Session) => s.pinned && s.therapistId === therapistId && s.day === day
  return week.sessions.some(hit) ? { ...week, sessions: week.sessions.map((s) => (hit(s) ? unpinned(s) : s)) } : week
}

/**
 * "Plasează oricum": the uncovered or unplaced session `id` goes to `at` (a slot from explainUncovered that
 * may bend a cap or a child's wait), pinned, under its own id. An open proposal shows it as kept; it is
 * patched rather than regenerated, so an Optimizează proposal keeps its improvements and the bent cap
 * does not push another session off that day.
 */
export function placeAnyway(state: AppState, id: string, at: Session): AppState {
  const placed: Session = { ...at, id, pinned: true }
  const inWeek = state.week.sessions.some((s) => s.id === id)
  return {
    ...state,
    week: {
      ...state.week,
      sessions: inWeek ? state.week.sessions.map((s) => (s.id === id ? placed : s)) : [...state.week.sessions, placed],
      ...(state.week.unplaced && { unplaced: state.week.unplaced.filter((s) => s.id !== id) }),
    },
    unplacedReasons: Object.fromEntries(Object.entries(state.unplacedReasons).filter(([k]) => k !== id)),
    proposal: state.proposal?.map((i) =>
      i.status === 'uncovered' && i.session.id === id ? { session: placed, status: 'kept' as const, reasons: [] } : i) ?? null,
  }
}

/**
 * The proposal becomes the base week. Uncovered sessions are kept in `week.unplaced` at their
 * original slot, with their reasons, so the next generate() retries them. Fixed pauses the new week
 * no longer needs (see unneededPauses) are removed.
 */
export function approve(state: AppState): AppState {
  if (!state.proposal) return state
  const uncovered = state.proposal.filter((i) => i.status === 'uncovered')
  const sessions = placedSessions(state.proposal)
  const gone = new Set(unneededPauses(state.week, { sessions }, state.data))
  return {
    ...state,
    data: gone.size ? { ...state.data, blocks: state.data.blocks.filter((b) => !gone.has(b)) } : state.data,
    week: {
      sessions,
      unplaced: uncovered.map((i) => i.session),
    },
    proposal: null,
    unplacedReasons: Object.fromEntries(uncovered.map((i) => [i.session.id, i.reasons])),
  }
}

/** An imported workbook replaces the data and the usual week; the current week and the open proposal are dropped. */
export const applyImport = ({ data, week, warnings }: ImportResult): AppState => ({
  ...initialState(),
  data,
  week,
  importWarnings: warnings,
})
