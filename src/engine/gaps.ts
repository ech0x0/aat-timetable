import type { Day, PlannerData, Session } from '../model'

/** Which gentle Optimizează limit a gap fix breaks (M12). */
export type GapBend = 'bigShift' | 'otherHalf' | 'otherDay'

/** The smallest change that removes one child's wait over 30 minutes on one day, beyond Optimizează's limits. */
export interface GapFix {
  childId: string
  day: Day
  /** The wait it removes, in minutes. */
  wait: number
  /** Each moved session, from and to (same id); one or two of them. */
  moves: { from: Session; to: Session }[]
  bends: GapBend[]
}

/**
 * For every wait over 30 minutes left in `week`, the smallest fix that keeps every hard rule and the child's
 * Max. bloc but may break Optimizează's limits; waits with no such fix are left out.
 * shortcut: stub until the M12 engine task; returns nothing.
 */
export function gapFixes(_week: Session[], _data: PlannerData): GapFix[] {
  return []
}
