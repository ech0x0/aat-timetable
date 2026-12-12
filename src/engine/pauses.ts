import { MAX_STRETCH, PAUSE_MINUTES, PAUSE_WINDOW, STEP } from '../model/constants'
import type { Block, Day, PlannerData, Session, Week } from '../model/types'

type Span = { start: number; end: number }

/** The flexible pause the therapist needs that day, in minutes (the longest if several), or 0. */
const needed = (therapistId: string, day: Day, data: PlannerData) =>
  Math.max(0, ...(data.pauses ?? []).filter((p) => p.therapistId === therapistId && p.day === day).map((p) => p.minutes))

/**
 * Where the therapist's flexible pause goes that day, given their sessions: the free stretch in
 * PAUSE_WINDOW nearest 13:00, clear of sessions and of red or absent time (a fixed pause is free:
 * it is a pause). Null when it does not fit; undefined when none is needed.
 */
export function pauseSlot(therapistId: string, day: Day, sessions: Session[], data: PlannerData): Span | null | undefined {
  const minutes = needed(therapistId, day, data)
  if (!minutes) return undefined
  const busy: Span[] = [
    ...sessions,
    ...data.blocks.filter((b) => b.therapistId === therapistId && b.day === day && b.kind !== 'pauză'),
  ]
  const middle = (PAUSE_WINDOW.start + PAUSE_WINDOW.end) / 2
  let best: Span | null = null
  for (let start = PAUSE_WINDOW.start; start + minutes <= PAUSE_WINDOW.end; start += STEP) {
    const end = start + minutes
    if (busy.some((b) => b.start < end && start < b.end)) continue
    if (!best || Math.abs(start + minutes / 2 - middle) < Math.abs(best.start + minutes / 2 - middle)) best = { start, end }
  }
  return best
}

/**
 * Whether a therapist's day (their sessions that day) leaves the pauses they need: room for a flexible
 * pause entered for the day, and no run of sessions of MAX_STRETCH or longer without a PAUSE_MINUTES break.
 * An absent day needs nothing, and a flexible pause that red time alone leaves no room for is not the sessions' fault.
 */
export function pauseOk(therapistId: string, day: Day, sessions: Session[], data: PlannerData): boolean {
  if (!sessions.length || data.blocks.some((b) => b.therapistId === therapistId && b.day === day && b.kind === 'absent')) return true
  if (pauseSlot(therapistId, day, sessions, data) === null && pauseSlot(therapistId, day, [], data) !== null) return false
  const sorted = [...sessions].sort((a, b) => a.start - b.start)
  let runStart = sorted[0].start
  let runEnd = sorted[0].end
  for (const s of sorted.slice(1)) {
    if (s.start - runEnd >= PAUSE_MINUTES) runStart = s.start
    runEnd = Math.max(runEnd, s.end)
    if (runEnd - runStart >= MAX_STRETCH) return false
  }
  return runEnd - runStart < MAX_STRETCH
}

/**
 * Fixed pauses ("pauză" blocks) the proposed week `after` no longer needs: the therapist works that day, but
 * has no session before the pause or none after it, so it is no break. Kept: pauses on an absent day (the
 * absence is temporary), on a day without sessions in `before` and `after` (planned ahead), and under a session.
 */
export function unneededPauses(before: Week, after: Week, data: PlannerData): Block[] {
  return data.blocks.filter((b) => {
    if (b.kind !== 'pauză') return false
    const mine = (w: Week) => w.sessions.filter((s) => s.therapistId === b.therapistId && s.day === b.day)
    const own = mine(after)
    if (!own.length && !mine(before).length) return false
    if (data.blocks.some((a) => a.kind === 'absent' && a.therapistId === b.therapistId && a.day === b.day)) return false
    if (own.some((s) => s.start < b.end && b.start < s.end)) return false
    return !(own.some((s) => s.end <= b.start) && own.some((s) => s.start >= b.end))
  })
}
