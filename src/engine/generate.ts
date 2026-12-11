import type { PlannerData, Proposal, Week } from '../model/types'

/**
 * Keeps every base session that is still valid and re-places the invalid ones (same day first,
 * then other days, groups only as a last resort). Whatever cannot be placed is returned as
 * 'uncovered' with the reasons that blocked it. Deterministic.
 */
export function generate(base: Week, _data: PlannerData): Proposal {
  // TODO(milestone 2): implement. Stub keeps everything.
  return base.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] }))
}
