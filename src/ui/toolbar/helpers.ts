import { demoData } from '../../model'
import type { Day, PlannerData } from '../../model'
import { demoLargeData } from '../../model/demoLarge'

// The people and rules, which both weeks share; blocks and sessions change with every absence and are left out.
const shared = (d: PlannerData) => JSON.stringify([d.therapists, d.children, d.compat, d.groups])
const DEMOS = [demoData, demoLargeData].map(shared)

/** True when the therapists, children, compatibilities and groups are one of the built-in demos, unchanged. */
export const isDemoData = (data: PlannerData) => DEMOS.includes(shared(data))

/**
 * What the absence button does with the picked days: when every one is already absent it clears them all,
 * otherwise it marks the ones not yet absent (and leaves the absent ones as they are).
 */
export function absenceDays(picked: Day[], absent: (day: Day) => boolean): { clear: boolean; days: Day[] } {
  const free = picked.filter((d) => !absent(d))
  return free.length ? { clear: false, days: free } : { clear: true, days: picked }
}

/** Today as YYYY-MM-DD, for file names. */
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Hands a blob to the browser as a download named `name`. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
