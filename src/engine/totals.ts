import { CAPS, DAYS, STEP } from '../model'
import type { Minutes, Therapist, Week } from '../model'

export interface TherapistTotals {
  /** Worked minutes per day, index 0-4 (Luni-Vineri). */
  days: Minutes[]
  week: Minutes
  dayCap: Minutes
  weekCap: Minutes
  dayOver: boolean[]
  weekOver: boolean
}

/**
 * Minutes a therapist works per day and per week, against the contract caps.
 * Time is the union of occupied 30-minute slots, so a group session (or any
 * overlap) counts once.
 */
export function therapistTotals(week: Week, therapist: Therapist): TherapistTotals {
  const slots = DAYS.map(() => new Set<number>())
  for (const s of week.sessions) {
    if (s.therapistId !== therapist.id) continue
    for (let t = s.start; t < s.end; t += STEP) slots[s.day].add(t)
  }
  const days = slots.map((set) => set.size * STEP)
  const total = days.reduce((a, b) => a + b, 0)
  const { dayMinutes, weekMinutes } = CAPS[therapist.contractHours]
  return {
    days,
    week: total,
    dayCap: dayMinutes,
    weekCap: weekMinutes,
    dayOver: days.map((m) => m > dayMinutes),
    weekOver: total > weekMinutes,
  }
}
