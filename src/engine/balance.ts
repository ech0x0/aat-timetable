import { DAY_END, DAY_START, STEP } from '../model/constants'
import type { PlannerData, Proposal, ReasonCode, Session, Week } from '../model/types'
import { inGroup, waitCost } from './generate'
import { therapistTotals } from './totals'
import { context, hardCodes, isCompatible } from './validate'

/** Per therapist: share of the weekly cap (0..1) and minutes per day; for the before → after summary. */
export interface Load {
  therapistId: string
  share: number
  days: number[]
}

/** Each therapist's share of their weekly cap and minutes per day in `sessions`. */
export const loads = (sessions: Session[], data: PlannerData): Load[] =>
  data.therapists.map((t) => {
    const x = therapistTotals({ sessions }, t)
    return { therapistId: t.id, share: x.week / x.weekCap, days: x.days }
  })

/** The furthest a balanceDay move shifts a session's start from its original time, in minutes. */
const DAY_SHIFT = 60
/** Weight of one hour of a therapist's day spread (squared) against one share point off the mean (squared). */
const SPREAD_WEIGHT = 8

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0)

/** A therapist's day spread: their longest day minus their shortest, counting only days they work, in minutes. */
export const spread = (days: number[]) => {
  const worked = days.filter((m) => m > 0)
  return worked.length ? Math.max(...worked) - Math.min(...worked) : 0
}

/**
 * The imbalance Echilibrează lowers: how far each therapist's share of their weekly cap is from the
 * team's mean (in percentage points, squared), plus each therapist's day spread (in hours, squared,
 * times SPREAD_WEIGHT). `minutes` maps each therapist to their minutes per day.
 */
function imbalance(minutes: Map<string, number[]>, caps: Map<string, number>): number {
  const shares = [...minutes].map(([id, days]) => (100 * sum(days)) / caps.get(id)!)
  const mean = sum(shares) / shares.length
  return sum(shares.map((s) => (s - mean) ** 2)) + SPREAD_WEIGHT * sum([...minutes.values()].map((d) => (spread(d) / 60) ** 2))
}

/**
 * Echilibrează (M14): evens out the therapists' load, each therapist near the same share of their contract cap
 * and their days within about an hour of each other. Step by step it makes the move that lowers the imbalance
 * most, looking for one in this order of preference, a later kind only when no earlier one lowers it:
 * 1. another compatible therapist who already works with the child that week, same day and time ('balance');
 * 2. the same therapist on another day the child already comes, start within 60 minutes of the original ('balanceDay');
 * 3. any compatible therapist, same day and time ('balance').
 * When no single move lowers it, two moves together may (the lower kind of the two first): a day often only
 * evens out when one session leaves it and another comes. Every hard rule holds (caps, blocks, availability, Max./zi, Max. bloc), no child waits longer on any day,
 * pinned sessions and groups stay, and only therapists who work in the week take sessions. Deterministic.
 * The proposal is approved per child, like Optimizează; `base.unplaced` stays uncovered.
 */
export function balanceWeek(base: Week, data: PlannerData): Proposal {
  const ctx = context(data, base.sessions)
  const week = [...base.sessions]
  const team = data.therapists.filter((t) => week.some((s) => s.therapistId === t.id))
  const minutes = new Map(team.map((t) => [t.id, therapistTotals({ sessions: week }, t).days]))
  const caps = new Map(team.map((t) => [t.id, therapistTotals({ sessions: [] }, t).weekCap]))
  const movable = (s: Session) => !s.pinned && s.childIds.length === 1 && minutes.has(s.therapistId) && !inGroup(s, week)
  /** Moves session `s` to `to` in `minutes`, or back with sign -1 (a movable session shares no therapist time). */
  const shift = (s: Session, to: Session, sign = 1) => {
    minutes.get(s.therapistId)![s.day] -= sign * (s.end - s.start)
    minutes.get(to.therapistId)![to.day] += sign * (s.end - s.start)
  }
  /** The imbalance after `moves` (pairs of session and where it goes). */
  const costIf = (moves: [Session, Session][]) => {
    for (const [s, to] of moves) shift(s, to)
    const cost = imbalance(minutes, caps)
    for (const [s, to] of moves) shift(s, to, -1)
    return cost
  }
  /** Moves of each kind (1-3, see above) for session `i`. */
  const options = (i: number, kind: number): Session[] => {
    const s = week[i]
    const child = s.childIds[0]
    if (kind === 2) {
      const out: Session[] = []
      const orig = base.sessions[i]
      const days = new Set(week.filter((o) => o !== s && o.childIds.includes(child) && o.day !== s.day).map((o) => o.day))
      for (const day of [...days].sort((a, b) => a - b))
        for (let start = Math.max(DAY_START, orig.start - DAY_SHIFT); start <= orig.start + DAY_SHIFT && start + s.end - s.start <= DAY_END; start += STEP)
          out.push({ ...s, day, start, end: start + s.end - s.start })
      return out
    }
    const familiar = new Set(week.filter((o) => o !== s && o.childIds.includes(child)).map((o) => o.therapistId))
    return team
      .filter((t) => t.id !== s.therapistId && isCompatible({ therapistId: t.id, childIds: s.childIds }, ctx) && (kind === 1) === familiar.has(t.id))
      .map((t) => ({ ...s, therapistId: t.id }))
  }
  /**
   * Whether moving week[i] to `to` keeps every hard rule and makes no child wait longer on either day, in
   * `week` or, given, in `now` (the week with other moves of the same step).
   */
  const fits = (i: number, to: Session, now = week) => {
    const s = week[i]
    const others = now.filter((_, j) => j !== i)
    const same = to.day === s.day && to.start === s.start
    // At the same day and time the child's block is unchanged, so a block over Max. bloc there is no new one.
    if (hardCodes(to, others, ctx, false).some((c) => !same || c !== 'childLongBlock')) return false
    if (same) return true
    const after = [...others, to]
    return s.childIds.every((c) => [s.day, to.day].every((d) => waitCost(c, d, after) <= waitCost(c, d, week)))
  }
  /** Whether the moves of a step, each fine alone, are still fine together. */
  const together = (step: Move[]) => {
    if (step.length < 2) return true
    const next = [...week]
    for (const m of step) next[m.i] = m.to
    return step.every((m) => fits(m.i, m.to, next))
  }

  type Move = { i: number; to: Session; kind: number }
  // Each accepted step lowers the imbalance, so the loop ends; the epsilon keeps float noise out.
  for (let now = imbalance(minutes, caps); ; ) {
    const moves: Move[] = []
    week.forEach((s, i) => {
      if (movable(s)) for (const kind of [1, 2, 3]) for (const to of options(i, kind)) if (fits(i, to)) moves.push({ i, to, kind })
    })
    let best: { step: Move[]; cost: number } | undefined
    const consider = (step: Move[]) => {
      const cost = costIf(step.map((m) => [week[m.i], m.to]))
      if (cost < now - 1e-9 && (!best || cost < best.cost - 1e-9) && together(step)) best = { step, cost }
    }
    for (let kind = 1; kind <= 3 && !best; kind++) for (const m of moves) if (m.kind === kind) consider([m])
    // No single move helps: two together, the lower kind of the two first (one may only pay off with the other).
    // shortcut: every pair of valid moves is tried (quadratic); fine for weeks of about 100 sessions, bound it for much larger ones.
    for (let kind = 1; kind <= 3 && !best; kind++)
      moves.forEach((a, k) => {
        for (const b of moves.slice(k + 1)) if (a.i !== b.i && Math.max(a.kind, b.kind) === kind) consider([a, b])
      })
    if (!best) break
    for (const m of best.step) {
      shift(week[m.i], m.to)
      week[m.i] = m.to
    }
    now = best.cost
  }

  return [
    ...base.sessions.map((from, i) => {
      const s = week[i]
      const why: ReasonCode[] = []
      if (s.therapistId !== from.therapistId) why.push('balance')
      if (s.day !== from.day || s.start !== from.start) why.push('balanceDay')
      return why.length ? { session: s, status: 'moved' as const, from, reasons: why } : { session: from, status: 'kept' as const, reasons: [] }
    }),
    ...(base.unplaced ?? []).map((session) => {
      const reasons = hardCodes(session, week, ctx)
      return { session, status: 'uncovered' as const, reasons: reasons.length ? reasons : ['noFreeSlot' as const] }
    }),
  ]
}
