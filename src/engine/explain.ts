import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import type { Day, PlannerData, ReasonCode, Session } from '../model/types'
import { unpinned } from '../model/session'
import { therapistTotals } from './totals'
import { context, hardCodes, isCompatible, type Ctx } from './validate'

/** The only rules "Plasează oricum" may bend: the therapist's caps and the child's wait between sessions. */
export const BENDABLE: ReasonCode[] = ['dailyCap', 'weeklyCap', 'childWait']

/** The longest a child may wait between two sessions of a day (the brief's rule). */
const MAX_WAIT = 30

export interface Explanation {
  /**
   * Each compatible therapist with the codes of their least-bad slot on the session's day, and that slot
   * (so the UI can name the busy hour or the hours over the cap).
   */
  therapists: { therapistId: string; reasons: ReasonCode[]; slot: Session }[]
  /** The best slot in the week that breaks only BENDABLE rules, if any (the first of `candidates`). */
  nearest?: { session: Session; bends: ReasonCode[] }
  /** Up to MAX_CANDIDATES such slots, best first, at most one per therapist and day. */
  candidates: { session: Session; bends: ReasonCode[] }[]
}

/** How many slots "Plasează oricum" offers for one session. */
const MAX_CANDIDATES = 3

interface Scored {
  s: Session
  codes: ReasonCode[]
  /** Codes that cannot be bent. */
  hard: number
  /** Minutes over the caps plus minutes a child would wait over MAX_WAIT. */
  over: number
}

/** Minutes past MAX_WAIT the longest-waiting child of `s` would wait for it (0 when none waits too long). */
export function waitOver(s: Session, week: Session[]): number {
  let worst = 0
  for (const c of s.childIds) {
    let near: number | null = null
    for (const o of week) {
      if (o.day !== s.day || !o.childIds.includes(c)) continue
      const d = Math.max(0, s.start - o.end, o.start - s.end)
      if (near === null || d < near) near = d
    }
    if (near !== null) worst = Math.max(worst, near - MAX_WAIT)
  }
  return worst
}

function score(s: Session, orig: Session, week: Session[], ctx: Ctx): Scored {
  // No approved-group sharing: a suggested slot never overlaps another session of the therapist.
  // As in generate: at the original day and time any wait or long block was already in the week, so it is no new one.
  const same = s.day === orig.day && s.start === orig.start
  const codes = hardCodes(s, week, ctx, false).filter((c) => !same || c !== 'childLongBlock')
  const wait = same ? 0 : waitOver(s, week)
  if (wait > 0) codes.push('childWait')
  const t = ctx.therapists.get(s.therapistId)
  let over = wait
  if (t) {
    const tot = therapistTotals({ sessions: [...week.filter((o) => o.therapistId === t.id), s] }, t)
    over += Math.max(0, tot.days[s.day] - tot.dayCap) + Math.max(0, tot.week - tot.weekCap)
  }
  return { s, codes, hard: codes.filter((c) => !BENDABLE.includes(c)).length, over }
}

const cmp = (a: number[], b: number[]) => a.reduce((r, x, i) => r || x - b[i], 0)

/**
 * Why an uncovered `session` fits nowhere, per compatible therapist, and the nearest slots that only bend
 * a cap or a child's wait (up to MAX_CANDIDATES, one per therapist and day): same day first, then the fewest and smallest overruns, then closest in time, the
 * session's own therapist first. Never past an absence, a block, an overlap, incompatibility or the child's
 * availability. `week` holds the sessions placed around it. A child without a Max. bloc gets their longest
 * block in `baseWeek`, the week being replanned (by default `week` with the session at its own slot).
 * Deterministic.
 */
export function explainUncovered(session: Session, week: Session[], data: PlannerData, baseWeek: Session[] = [...week, session]): Explanation {
  const ctx = context(data, baseWeek)
  const others = week.filter((o) => o.id !== session.id)
  const dur = session.end - session.start
  const base = unpinned(session)
  const rank = (id: string) => (id === session.therapistId ? -1 : data.therapists.findIndex((t) => t.id === id))
  const slots = (therapistId: string, day: Day) => {
    const out: Scored[] = []
    for (let start = DAY_START; start + dur <= DAY_END; start += STEP)
      out.push(score({ ...base, therapistId, day, start, end: start + dur }, session, others, ctx))
    return out
  }
  const compatible = data.therapists.filter((t) => isCompatible({ therapistId: t.id, childIds: session.childIds }, ctx))

  // Slots inside the child's availability come first, so the reason shown is what blocks inside that window;
  // "childUnavailable" is the reason only when no slot that day fits the child at all.
  const outside = (x: Scored) => (x.codes.includes('childUnavailable') ? 1 : 0)
  const therapists = compatible.flatMap((t) => {
    const best = slots(t.id, session.day).sort((a, b) =>
      cmp([outside(a), a.hard, a.codes.length, a.over, Math.abs(a.s.start - session.start), a.s.start],
        [outside(b), b.hard, b.codes.length, b.over, Math.abs(b.s.start - session.start), b.s.start]))[0]
    return best ? [{ therapistId: t.id, reasons: best.codes, slot: best.s }] : []
  })

  const key = (x: Scored) => [
    x.s.day === session.day ? 0 : 1, x.codes.length, x.over, Math.abs(x.s.day - session.day), x.s.day,
    Math.abs(x.s.start - session.start), rank(x.s.therapistId), x.s.start,
  ]
  // One per therapist and day, so the choices differ by more than half an hour.
  const seen = new Set<string>()
  const candidates = compatible
    .flatMap((t) => DAYS.flatMap((day) => slots(t.id, day)))
    .filter((x) => x.hard === 0)
    .sort((a, b) => cmp(key(a), key(b)))
    .filter((x) => {
      const k = `${x.s.therapistId}|${x.s.day}`
      return !seen.has(k) && !!seen.add(k)
    })
    .slice(0, MAX_CANDIDATES)
    .map((x) => ({ session: x.s, bends: x.codes }))

  return { therapists, ...(candidates[0] && { nearest: candidates[0] }), candidates }
}
