import { DAY_END, DAY_START, STEP } from '../model/constants'
import { demoData, demoWeek } from '../model/demo'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import type { Day, Minutes, PlannerData, Proposal, ReasonCode, Week } from '../model/types'
import type { ImportResult } from '../excel'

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

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    const s = raw ? (JSON.parse(raw) as Partial<AppState>) : null
    // Stored state comes from an older build or a manual edit: fall back to the demo if the shape is off.
    if (!s || !Array.isArray(s.data?.therapists) || !Array.isArray(s.week?.sessions)) return initialState()
    return {
      data: s.data,
      week: s.week,
      proposal: Array.isArray(s.proposal) ? s.proposal : null,
      unplacedReasons: s.unplacedReasons ?? {},
      importWarnings: Array.isArray(s.importWarnings) ? s.importWarnings : [],
    }
  } catch {
    return initialState()
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(KEY, JSON.stringify(state))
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
