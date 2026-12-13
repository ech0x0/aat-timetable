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


export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** With no Child.maxBlockMinutes, a child's cap is their longest block in the base week, but never below this. */
export const MIN_DEFAULT_BLOCK = 60
