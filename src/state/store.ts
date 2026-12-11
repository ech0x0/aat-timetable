import { DAY_END, DAY_START, STEP } from '../model/constants'
import { demoData, demoWeek } from '../model/demo'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import type { Day, Minutes, PlannerData, Proposal, ProposalItem, ReasonCode, Week } from '../model/types'
import type { ImportResult } from '../excel'
import { isSession, shapeError } from '../excel/shape'
import { CODE_ORDER } from '../engine/validate'

export interface AppState {
  data: PlannerData
  week: Week
  proposal: Proposal | null
  /** Last reasons for each session in `week.unplaced`, by session id. */
  unplacedReasons: Record<string, ReasonCode[]>
  /** Messages from the last Excel import, shown until the user dismisses them. */
  importWarnings: string[]
}

const KEY = 'aat-orar-v1'

export const initialState = (): AppState => ({ data: demoData, week: demoWeek, proposal: null, unplacedReasons: {}, importWarnings: [] })

/** Which built-in dataset to load: the AAT demo sheet (3 therapists, 10 children) or the larger invented one. */
export type DemoName = 'mic' | 'mare'

export const resetDemo = (which: DemoName): AppState =>
  which === 'mare' ? { ...initialState(), data: demoLargeData, week: demoLargeWeek } : initialState()

/** Shown once when the stored state could not be read. */
export const CORRUPT_WARNING =
  'Datele salvate în acest browser erau deteriorate și nu au putut fi încărcate; s-a încărcat orarul demonstrativ.'

const isCodes = (x: unknown) => Array.isArray(x) && x.every((c) => CODE_ORDER.includes(c))
const isItem = (x: unknown) => {
  const i = x as Partial<Record<keyof ProposalItem, unknown>> | null
  return !!i && typeof i === 'object' && isSession(i.session) && ['kept', 'moved', 'uncovered'].includes(i.status as string) &&
    (i.from === undefined || isSession(i.from)) && isCodes(i.reasons)
}

/** Stored state, or the demo when there is none; a stored state of the wrong shape gives the demo plus a warning. */
export function loadState(): AppState {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
    if (!raw) return initialState()
    const s = JSON.parse(raw) as Record<string, unknown> | null
    // Stored state comes from an older build or a manual edit, so every part is checked before use;
    // fields that older builds did not store get their defaults.
    const proposal = s?.proposal ?? null
    const unplacedReasons = s?.unplacedReasons ?? {}
    const importWarnings = s?.importWarnings ?? []
    if (
      s && typeof s === 'object' && !shapeError(s.data, s.week) &&
      (proposal === null || (Array.isArray(proposal) && proposal.every(isItem))) &&
      typeof unplacedReasons === 'object' && !Array.isArray(unplacedReasons) && Object.values(unplacedReasons).every(isCodes) &&
      Array.isArray(importWarnings) && importWarnings.every((w) => typeof w === 'string')
    ) {
      return { data: s.data, week: s.week, proposal, unplacedReasons, importWarnings } as AppState
    }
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
 * Toggles the red block on one 30-minute slot. Removing a slot from a longer red block
 * splits it, so the rest of the block stays red.
 */
export function toggleSlot(data: PlannerData, therapistId: string, day: Day, start: Minutes): PlannerData {
  const end = start + STEP
  const hit = data.blocks.find(
    (b) => b.therapistId === therapistId && b.day === day && b.kind === 'roșu' && b.start < end && start < b.end,
  )
  if (!hit) return { ...data, blocks: [...data.blocks, { therapistId, day, start, end, kind: 'roșu' }] }
  const rest = [
    { ...hit, end: start },
    { ...hit, start: end },
  ].filter((b) => b.end > b.start)
  return { ...data, blocks: data.blocks.flatMap((b) => (b === hit ? rest : [b])) }
}

/**
 * The proposal becomes the base week. Uncovered sessions are kept in `week.unplaced` at their
 * original slot, with their reasons, so the next generate() retries them.
 */
export function approve(state: AppState): AppState {
  if (!state.proposal) return state
  const uncovered = state.proposal.filter((i) => i.status === 'uncovered')
  return {
    ...state,
    week: {
      sessions: state.proposal.filter((i) => i.status !== 'uncovered').map((i) => i.session),
      unplaced: uncovered.map((i) => i.session),
    },
    proposal: null,
    unplacedReasons: Object.fromEntries(uncovered.map((i) => [i.session.id, i.reasons])),
  }
}

/** An imported workbook replaces the data and the base week; the open proposal is dropped. */
export const applyImport = ({ data, week, warnings }: ImportResult): AppState => ({
  data,
  week,
  proposal: null,
  unplacedReasons: {},
  importWarnings: warnings,
})
