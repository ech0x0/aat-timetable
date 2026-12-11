import type { PlannerData, Violation, Week } from '../model/types'

/**
 * Checks a week against every constraint: blocked time, therapist overlap, child overlap,
 * child availability, compatibility, daily/weekly caps, forbidden groups and child gaps over 30 minutes.
 * An empty result means the week is valid.
 */
export function validate(_week: Week, _data: PlannerData): Violation[] {
  // TODO(milestone 1/2): implement
  return []
}
