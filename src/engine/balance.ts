import type { PlannerData, Proposal, Week } from '../model'

/**
 * Echilibrează (M14): evens out the therapists' load, each therapist near the same share of their contract cap
 * and their days within about an hour of each other, by moves in this order of preference:
 * 1. another compatible therapist who already works with the child that week, same day and time ('balance');
 * 2. the same therapist on another day the child already comes, start within 60 minutes ('balanceDay');
 * 3. any compatible therapist, same day and time ('balance').
 * Every hard rule holds, no child waits longer, pins and groups stay. Approved per child, like Optimizează.
 * shortcut: stub until the M14 engine task; keeps every session.
 */
export function balanceWeek(base: Week, _data: PlannerData): Proposal {
  return base.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] }))
}

/** Per therapist: share of the weekly cap (0..1) and minutes per day; for the before → after summary. */
export interface Load {
  therapistId: string
  share: number
  days: number[]
}
