import { validate } from '../../engine'
import type { Load } from '../../engine'
import { therapistTotals } from '../../engine/totals'
import { hours } from '../grid/layout'
import { moves, placedSessions } from '../../model'
import type { PlannerData, Proposal, ReasonCode, Week } from '../../model'

// [label, the violation codes it counts]
const METRICS: [string, ReasonCode[]][] = [
  ['Așteptări de peste 30 de minute', ['childGap']],
  ['Depășiri ale limitei de ore', ['dailyCap', 'weeklyCap']],
]

export interface Benefits {
  /** [label, count in the base week, count in the proposal] */
  rows: [string, number, number][]
  /** Children with a moved or uncovered session: the families to call. */
  families: number
}

/** What the proposal changes for the people involved, against the base week it was made from. */
export function benefits(week: Week, data: PlannerData, proposal: Proposal): Benefits {
  const before = validate(week, data)
  const after = validate({ sessions: placedSessions(proposal) }, data)
  const count = (list: typeof before, codes: ReasonCode[]) => list.filter((v) => codes.includes(v.code)).length
  const moved = moves(proposal)
  const changed = proposal.filter((i) => i.status === 'uncovered' || moved.has(i.session.id))
  return {
    rows: METRICS.map(([label, codes]) => [label, count(before, codes), count(after, codes)]),
    families: new Set(changed.flatMap((i) => i.session.childIds)).size,
  }
}

/** Each therapist's share of the weekly cap and minutes per day in `week` (group time counts once). */
export const loads = (week: Week, data: PlannerData): Load[] =>
  data.therapists.map((t) => {
    const x = therapistTotals(week, t)
    return { therapistId: t.id, share: x.week / x.weekCap, days: x.days }
  })

// The gap between a therapist's longest and shortest working day; days without sessions are days off, not short days.
const spread = (days: number[]) => {
  const worked = days.filter((m) => m > 0)
  return worked.length ? Math.max(...worked) - Math.min(...worked) : 0
}
const percent = (share: number) => `${Math.round(share * 100)}%`

/** After Echilibrează, per therapist: "Ș.: 75% → 62%, diferența dintre zile 3 h → 1,5 h" (share of the contract, then the gap between the longest and shortest day). */
export function balanceLines(week: Week, data: PlannerData, proposal: Proposal): string[] {
  const after = loads({ sessions: placedSessions(proposal) }, data)
  return loads(week, data).map((b, i) => {
    const a = after[i]
    const name = data.therapists[i].name
    return `${name}: ${percent(b.share)} → ${percent(a.share)}, diferența dintre zile ${hours(spread(b.days))} h → ${hours(spread(a.days))} h`
  })
}
