import { validate } from '../../engine'
import { moves, placedSessions } from '../../model'
import type { PlannerData, Proposal, ReasonCode, Week } from '../../model'

// [label, the violation codes it counts]
const METRICS: [string, ReasonCode[]][] = [
  ['Așteptări de peste 30 de minute', ['childGap']],
  ['Zile de terapeut fără pauză', ['noPause']],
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
