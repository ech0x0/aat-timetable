import { DAY_END, DAY_START, DAYS } from '../model/constants'
import { placedSessions, unpinned } from '../model/session'
import { demoData, demoWeek } from '../model/demo'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import type { Block, ChildAbsence, Day, Minutes, PlannerData, Proposal, ProposalItem, ReasonCode, Session, Week } from '../model/types'
import type { ImportResult } from '../excel'
import { isSession, shapeError } from '../excel/shape'
import { uniqueId } from '../excel/util'
import { CODE_ORDER } from '../engine/validate'
import type { GapFix } from '../engine/gaps'
import { effectiveProposal } from './approval'

/** What made the open proposal: Generează (approved whole), Optimizează or Echilibrează (both approved per child). */
export type ProposalKind = 'generate' | 'optimize' | 'balance'

/** Which week is on screen: the usual week (repeated every week) or this week. */
export type View = 'usual' | 'current'

/** This week's own parts: its sessions, blocks and child absences. Therapists, children, compat and groups are shared. */
export interface CurrentWeek {
  week: Week
  blocks: Block[]
  childAbsences: ChildAbsence[]
  unplacedReasons: Record<string, ReasonCode[]>
}

export interface AppState {
  /** The usual week's data (its blocks and child absences; the rest is shared with the current week). */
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
  /**
   * After Optimizează, the children whose changes Aprobă applies (ticked in the per-child list); null after
   * Generează, which is approved all or nothing. Only meaningful while `proposal` is open.
   */
  accepted: string[] | null
  /** What made the open proposal; only meaningful while `proposal` is open. */
  proposalKind: ProposalKind
}

const KEY = 'aat-orar-v1'

/** Flexible pauses are gone (M9): data saved or built with them loads without them. */
const dropPauses = (data: PlannerData): PlannerData => {
  if (!('pauses' in data)) return data
  const { pauses: _, ...rest } = data
  return rest
}

export const initialState = (): AppState => ({
  data: dropPauses(demoData), week: demoWeek, proposal: null, unplacedReasons: {}, importWarnings: [], view: 'usual', current: null, keepTherapist: true, accepted: null, proposalKind: 'generate',
})

/** Which built-in dataset to load: the AAT demo sheet (3 therapists, 10 children) or the larger invented one. */
export type DemoName = 'mic' | 'mare'

export const resetDemo = (which: DemoName): AppState =>
  which === 'mare' ? { ...initialState(), data: dropPauses(demoLargeData), week: demoLargeWeek } : initialState()

/** Shown once when the stored state could not be read. */
export const CORRUPT_WARNING =
  'Datele salvate în acest browser erau deteriorate și nu au putut fi încărcate; s-a încărcat orarul demonstrativ.'

const isCodes = (x: unknown) => Array.isArray(x) && x.every((c) => CODE_ORDER.includes(c))
const isReasons = (x: unknown) =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every(isCodes)
const isChildAbsences = (x: unknown) =>
  x === undefined || (Array.isArray(x) && x.every((a) => !!a && typeof a.childId === 'string' && DAYS.includes(a.day)))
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
  // shortcut: drops the pre-M9 'noPause' code from every array in the save (a child or therapist id equal to 'noPause' would go too); remove once no save older than M9 remains.
  const s = JSON.parse(JSON.stringify(x ?? null), (_, v) => (Array.isArray(v) ? v.filter((c) => c !== 'noPause') : v)) as Record<string, unknown> | null
  const proposal = s?.proposal ?? null
  const unplacedReasons = s?.unplacedReasons ?? {}
  const importWarnings = s?.importWarnings ?? []
  // Saved before the current week existed: the usual week only.
  const view = s?.view ?? 'usual'
  const c = (s?.current ?? null) as Record<string, unknown> | null
  const keepTherapist = s?.keepTherapist ?? true
  // Saved before per-child approval: the proposal is approved whole.
  const accepted = s?.accepted ?? null
  // Saved before Echilibrează: a per-child proposal came from Optimizează.
  const proposalKind = s?.proposalKind ?? (accepted ? 'optimize' : 'generate')
  // Flexible pauses (saved before M9) are dropped.
  const current = c && { week: c.week, blocks: c.blocks, childAbsences: c.childAbsences ?? [], unplacedReasons: c.unplacedReasons ?? {} }
  if (
    s && typeof s === 'object' && !shapeError(s.data, s.week) && isChildAbsences((s.data as PlannerData).childAbsences) &&
    (proposal === null || (Array.isArray(proposal) && proposal.every(isItem))) &&
    isReasons(unplacedReasons) &&
    Array.isArray(importWarnings) && importWarnings.every((w) => typeof w === 'string') &&
    (view === 'usual' || view === 'current') &&
    typeof keepTherapist === 'boolean' &&
    (accepted === null || (Array.isArray(accepted) && accepted.every((id) => typeof id === 'string'))) &&
    ['generate', 'optimize', 'balance'].includes(proposalKind as string) &&
    (c === null || (typeof c === 'object' && !!current && !shapeError({ ...(s.data as object), blocks: current.blocks }, current.week) &&
      isChildAbsences(current.childAbsences) && isReasons(current.unplacedReasons)))
  ) {
    return { data: dropPauses(s.data as PlannerData), week: s.week, proposal, unplacedReasons, importWarnings, view, current, keepTherapist, accepted, proposalKind } as AppState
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

/** Who an absence is for: a therapist (a whole-day block) or a child (a child absence). A bare string is a therapist id. */
export type Who = { therapistId: string } | { childId: string }
const whoOf = (who: string | Who): Who => (typeof who === 'string' ? { therapistId: who } : who)

/** Whether `who` takes part in the session: its therapist, or one of its children. */
export function involves(s: Session, who: string | Who): boolean {
  const w = whoOf(who)
  return 'childId' in w ? s.childIds.includes(w.childId) : s.therapistId === w.therapistId
}

export function isAbsent(data: PlannerData, who: string | Who, day: Day): boolean {
  const w = whoOf(who)
  return 'childId' in w
    ? (data.childAbsences ?? []).some((a) => a.childId === w.childId && a.day === day)
    : data.blocks.some((b) => b.therapistId === w.therapistId && b.day === day && b.kind === 'absent')
}

/** Marks a therapist or a child absent for the whole day, or removes the absence if already set. */
export function toggleAbsent(data: PlannerData, who: string | Who, day: Day): PlannerData {
  const w = whoOf(who)
  const on = isAbsent(data, w, day)
  if ('childId' in w) {
    const list = data.childAbsences ?? []
    return {
      ...data,
      childAbsences: on ? list.filter((a) => !(a.childId === w.childId && a.day === day)) : [...list, { childId: w.childId, day }],
    }
  }
  const { therapistId } = w
  const blocks = on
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

/** Releases the therapist's or child's pinned sessions on a day (used when the day becomes an absence). */
export function releaseDay(week: Week, who: string | Who, day: Day): Week {
  const hit = (s: Session) => !!s.pinned && s.day === day && involves(s, who)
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
 * "Mută oricum": a long wait's fix (from gapFixes) is applied as is, each moved session pinned at its new slot,
 * so Generează and Optimizează leave it there. Offered only while no proposal is open.
 */
export function moveAnyway(state: AppState, moves: GapFix['moves']): AppState {
  const to = new Map(moves.map((m): [string, Session] => [m.to.id, { ...m.to, pinned: true }]))
  return { ...state, week: { ...state.week, sessions: state.week.sessions.map((s) => to.get(s.id) ?? s) }, proposal: null }
}

/**
 * The proposal becomes the base week: all of it after Generează, only the ticked children's changes after
 * Optimizează or Echilibrează. Uncovered sessions are kept in `week.unplaced` at their original slot, with their reasons,
 * so the next generate() retries them.
 */
export function approve(state: AppState): AppState {
  const proposal = effectiveProposal(state)
  if (!proposal) return state
  const uncovered = proposal.filter((i) => i.status === 'uncovered')
  const sessions = placedSessions(proposal)
  return {
    ...state,
    week: {
      sessions,
      unplaced: uncovered.map((i) => i.session),
    },
    proposal: null,
    accepted: null,
    unplacedReasons: Object.fromEntries(uncovered.map((i) => [i.session.id, i.reasons])),
  }
}

/** An imported workbook replaces the data and the usual week; the current week and the open proposal are dropped. */
export const applyImport = ({ data, week, warnings }: ImportResult): AppState => ({
  ...initialState(),
  data: dropPauses(data),
  week,
  importWarnings: warnings,
})
