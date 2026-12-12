import { STEP } from '../model/constants'
import type { Child, PlannerData, ReasonCode, Session, Therapist, Violation, Week } from '../model/types'
import { pauseOk } from './pauses'
import { therapistTotals } from './totals'

/** Display and tie-break order of reason codes. */
export const CODE_ORDER: ReasonCode[] = [
  'incompatible',
  'blocked',
  'childUnavailable',
  'therapistOverlap',
  'childOverlap',
  'forbiddenGroup',
  'dailyCap',
  'weeklyCap',
  'noPause',
  'childGap',
  'childHours',
  'childWait',
  'noFreeSlot',
  'balance',
  'shortenGap',
  'merged',
]

/**
 * Soft codes are reported by validate but never make the generator reject a session: it only moves
 * sessions to fix them when nothing else gets worse (closeGaps, makePauses).
 * The source sheet omits sessions with other therapists, so gaps in a base week are expected.
 */
export const isHard = (code: ReasonCode) => code !== 'childGap' && code !== 'noPause' && code !== 'childHours'

export interface Ctx {
  data: PlannerData
  therapists: Map<string, Therapist>
  children: Map<string, Child>
  compat: Set<string>
}

export function context(data: PlannerData): Ctx {
  return {
    data,
    therapists: new Map(data.therapists.map((t) => [t.id, t])),
    children: new Map(data.children.map((c) => [c.id, c])),
    compat: new Set(data.compat.map((c) => `${c.childId}|${c.therapistId}`)),
  }
}

export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end

/** A set of children sharing a therapist's time: fine alone, inside an approved group, or not. */
export function groupStatus(childIds: string[], ctx: Ctx): 'ok' | 'forbidden' | 'unapproved' {
  const set = new Set(childIds)
  if (ctx.data.groups.forbidden.some((g) => g.length > 0 && g.every((c) => set.has(c)))) return 'forbidden'
  if (set.size <= 1) return 'ok'
  return ctx.data.groups.allowed.some((g) => [...set].every((c) => g.includes(c))) ? 'ok' : 'unapproved'
}

export const isCompatible = (s: Pick<Session, 'therapistId' | 'childIds'>, ctx: Ctx) =>
  s.childIds.every((c) => ctx.compat.has(`${c}|${s.therapistId}`))

function childAvailable(childId: string, s: Session, ctx: Ctx): boolean {
  const windows = ctx.children.get(childId)?.availability.filter((w) => w.day === s.day) ?? []
  for (let t = s.start; t < s.end; t += STEP) if (!windows.some((w) => w.start <= t && t + STEP <= w.end)) return false
  return true
}

/**
 * Violations of one session against the rest of the week, caps and gaps excluded.
 * With allowGroups false, any overlap with the same therapist is a therapistOverlap, even an approved group.
 */
export function sessionViolations(s: Session, others: Session[], ctx: Ctx, allowGroups = true): Violation[] {
  const out: Violation[] = []
  const base = { sessionId: s.id, therapistId: s.therapistId, day: s.day }
  if (ctx.data.blocks.some((b) => b.therapistId === s.therapistId && b.day === s.day && overlaps(b, s)))
    out.push({ ...base, code: 'blocked' })
  for (const c of s.childIds) {
    if (!ctx.compat.has(`${c}|${s.therapistId}`)) out.push({ ...base, code: 'incompatible', childId: c })
    if (!childAvailable(c, s, ctx)) out.push({ ...base, code: 'childUnavailable', childId: c })
  }
  // A multi-child session must be an approved group; anything else is treated as not allowed.
  if (groupStatus(s.childIds, ctx) !== 'ok') out.push({ ...base, code: 'forbiddenGroup' })

  const sameTime = others.filter((o) => o.id !== s.id && o.day === s.day && overlaps(o, s))
  for (const o of sameTime)
    for (const c of s.childIds)
      if (o.childIds.includes(c)) out.push({ ...base, code: 'childOverlap', otherSessionId: o.id, childId: c })
  const shared = sameTime.filter((o) => o.therapistId === s.therapistId)
  if (shared.length) {
    const status = groupStatus([...s.childIds, ...shared.flatMap((o) => o.childIds)], ctx)
    const code: ReasonCode = !allowGroups || status === 'unapproved' ? 'therapistOverlap' : 'forbiddenGroup'
    if (!allowGroups || status !== 'ok') out.push({ ...base, code, otherSessionId: shared[0].id })
  }
  return out
}

/** Cap codes the session `s` causes when added to `others` (which are assumed within the caps). */
export function capCodes(s: Session, others: Session[], ctx: Ctx): ReasonCode[] {
  const t = ctx.therapists.get(s.therapistId)
  if (!t) return []
  const totals = therapistTotals({ sessions: [...others.filter((o) => o.therapistId === t.id), s] }, t)
  const out: ReasonCode[] = []
  if (totals.dayOver[s.day]) out.push('dailyCap')
  if (totals.weekOver) out.push('weeklyCap')
  return out
}

/** Unique hard reason codes, in CODE_ORDER, that stop `s` from joining `others`. */
export function hardCodes(s: Session, others: Session[], ctx: Ctx, allowGroups = true): ReasonCode[] {
  const codes = new Set<ReasonCode>([
    ...sessionViolations(s, others, ctx, allowGroups).map((v) => v.code),
    ...capCodes(s, others, ctx),
  ])
  return CODE_ORDER.filter((c) => codes.has(c) && isHard(c))
}

/**
 * Checks a week against every constraint: blocked time, therapist overlap, child overlap,
 * child availability, compatibility, daily/weekly caps, therapist pauses, forbidden groups and child gaps over 30 minutes.
 * An empty result means the week is valid.
 */
export function validate(week: Week, data: PlannerData): Violation[] {
  const ctx = context(data)
  const out = week.sessions.flatMap((s) => sessionViolations(s, week.sessions, ctx))

  // Caps: one violation per over-cap day (on its last session) and per over-cap week.
  for (const t of data.therapists) {
    const own = week.sessions.filter((s) => s.therapistId === t.id)
    if (!own.length) continue
    const totals = therapistTotals(week, t)
    const last = (list: Session[]) => list.reduce((a, b) => (b.day * 1440 + b.start > a.day * 1440 + a.start ? b : a))
    totals.dayOver.forEach((over, day) => {
      const daySessions = own.filter((s) => s.day === day)
      if (over) out.push({ code: 'dailyCap', sessionId: last(daySessions).id, therapistId: t.id, day: daySessions[0].day })
    })
    if (totals.weekOver) out.push({ code: 'weeklyCap', sessionId: last(own).id, therapistId: t.id })
    // Pauses: one violation per day without room for one, on its last session (like the caps).
    for (const day of new Set(own.map((s) => s.day))) {
      const daySessions = own.filter((s) => s.day === day)
      if (!pauseOk(t.id, day, daySessions, data)) out.push({ code: 'noPause', sessionId: last(daySessions).id, therapistId: t.id, day })
    }
  }

  // Gaps: a child waiting more than 30 minutes between two sessions on the same day.
  const byChildDay = new Map<string, Session[]>()
  for (const s of week.sessions)
    for (const c of s.childIds) {
      const key = `${c}|${s.day}`
      byChildDay.set(key, [...(byChildDay.get(key) ?? []), s])
    }
  for (const [key, list] of byChildDay) {
    const childId = key.split('|')[0]
    const sorted = [...list].sort((a, b) => a.start - b.start || a.end - b.end)
    let prev = sorted[0]
    let end = prev.end
    for (const s of sorted.slice(1)) {
      if (s.start - end > 30)
        out.push({ code: 'childGap', sessionId: s.id, otherSessionId: prev.id, childId, day: s.day })
      if (s.end > end) [prev, end] = [s, s.end]
    }
  }
  // Weekly targets: a child getting fewer hours than the coordinator set. Not tied to one session.
  for (const c of data.children)
    if (c.weeklyMinutes && childMinutes(week, c.id) < c.weeklyMinutes) out.push({ code: 'childHours', sessionId: '', childId: c.id })
  return out
}

/** Minutes of sessions the child has in the week. */
export const childMinutes = (week: Week, childId: string) =>
  week.sessions.filter((s) => s.childIds.includes(childId)).reduce((a, s) => a + s.end - s.start, 0)
