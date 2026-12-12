import type { ContractHours, Day } from './types'

export const STEP = 30
export const DAY_START = 8 * 60
export const DAY_END = 18 * 60 + 30
export const DAYS: Day[] = [0, 1, 2, 3, 4]
export const DAY_NAMES = ['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri'] as const

/** Therapy limits derived from the contract. These are caps, not targets. */
export const CAPS: Record<ContractHours, { dayMinutes: number; weekMinutes: number }> = {
  6: { dayMinutes: 5 * 60, weekMinutes: 25 * 60 },
  8: { dayMinutes: 6.5 * 60, weekMinutes: 32.5 * 60 },
}

export const hm = (h: number, m = 0) => h * 60 + m

/** Where a flexible pause must fit: around lunch. */
export const PAUSE_WINDOW = { start: 11 * 60, end: 15 * 60 }
/** A pause is at least this long; it is also the pause a therapist needs in a run of MAX_STRETCH. */
export const PAUSE_MINUTES = 30
/** A run of sessions this long or longer, without a PAUSE_MINUTES break, needs a pause. */
export const MAX_STRETCH = 5 * 60

export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
