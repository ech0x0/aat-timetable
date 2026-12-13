import { DAYS, MIN_DEFAULT_BLOCK, STEP } from '../model/constants'
import type { Child, PlannerData, ReasonCode, Session, Therapist, Violation, Week } from '../model/types'
import { therapistTotals } from './totals'

/** Display and tie-break order of reason codes. */
export const CODE_ORDER: ReasonCode[] = [
  'incompatible',
  'blocked',
  'childAbsent',
  'childUnavailable',
  'therapistOverlap',
  'childOverlap',
  'forbiddenGroup',
  'groupNotApproved',
  'dailyCap',
  'weeklyCap',
  'childDailyCap',
  'childLongBlock',
  'childGap',
  'childHours',
  'childWait',
  'noFreeSlot',
  'balance',
  'balanceDay',
  'makeRoom',
  'shortenGap',
  'merged',
  'groupSplit',
]

/**
 * Soft codes are reported by validate but never make the generator reject a session: it only moves
 * sessions to fix them when nothing else gets worse (closeGaps).
 * The source sheet omits sessions with other therapists, so gaps in a base week are expected.
 */
export const isHard = (code: ReasonCode) => code !== 'childGap' && code !== 'childHours' && code !== 'childLongBlock'

export interface Ctx {
  data: PlannerData
  therapists: Map<string, Therapist>
  children: Map<string, Child>
  compat: Set<string>
  /** Each child's longest block in the base week, in minutes: the Max. bloc of a child without one. Absent: no base week given. */
  longest?: Map<string, number>
}

/** The checking context. With `base` (the week being replanned), a child without a Max. bloc gets their longest block there. */
export function context(data: PlannerData, base?: Session[]): Ctx {
  const longest = base && new Map<string, number>()
  if (longest && base)
    for (const c of data.children)
      for (const day of DAYS)
        for (const b of childBlocks(base, c.id, day))
          longest.set(c.id, Math.max(longest.get(c.id) ?? 0, span(b)))
  return {
    data,
    therapists: new Map(data.therapists.map((t) => [t.id, t])),
    children: new Map(data.children.map((c) => [c.id, c])),
    compat: new Set(data.compat.map((c) => `${c.childId}|${c.therapistId}`)),
    ...(longest && { longest }),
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
    if (ctx.data.childAbsences?.some((a) => a.childId === c && a.day === s.day)) out.push({ ...base, code: 'childAbsent', childId: c })
    if (!ctx.compat.has(`${c}|${s.therapistId}`)) out.push({ ...base, code: 'incompatible', childId: c })
    if (!childAvailable(c, s, ctx)) out.push({ ...base, code: 'childUnavailable', childId: c })
  }
  // A multi-child session must be an approved group and never hold a forbidden set.
  const own = groupStatus(s.childIds, ctx)
  if (own !== 'ok') out.push({ ...base, code: own === 'forbidden' ? 'forbiddenGroup' : 'groupNotApproved' })

  const sameTime = others.filter((o) => o.id !== s.id && o.day === s.day && overlaps(o, s))
  for (const o of sameTime)
    for (const c of s.childIds)
      if (o.childIds.includes(c)) out.push({ ...base, code: 'childOverlap', otherSessionId: o.id, childId: c })
  const shared = sameTime.filter((o) => o.therapistId === s.therapistId)
  if (shared.length) {
    const status = groupStatus([...s.childIds, ...shared.flatMap((o) => o.childIds)], ctx)
    const code: ReasonCode = allowGroups && status === 'forbidden' ? 'forbiddenGroup' : 'therapistOverlap'
    if (!allowGroups || status !== 'ok') out.push({ ...base, code, otherSessionId: shared[0].id })
  }
  return out
}

/** Minutes of sessions the child has that day. */
const childDayMinutes = (sessions: Session[], childId: string, day: number) =>
  sessions.filter((s) => s.day === day && s.childIds.includes(childId)).reduce((a, s) => a + s.end - s.start, 0)

/** Cap codes the session `s` causes when added to `others` (which are assumed within the caps). */
export function capCodes(s: Session, others: Session[], ctx: Ctx): ReasonCode[] {
  const out: ReasonCode[] = []
  const t = ctx.therapists.get(s.therapistId)
  if (t) {
    const totals = therapistTotals({ sessions: [...others.filter((o) => o.therapistId === t.id), s] }, t)
    if (totals.dayOver[s.day]) out.push('dailyCap')
    if (totals.weekOver) out.push('weeklyCap')
  }
  const over = (c: string) => {
    const max = ctx.children.get(c)?.dailyMaxMinutes
    return max !== undefined && childDayMinutes([...others, s], c, s.day) > max
  }
  if (s.childIds.some(over)) out.push('childDailyCap')
  return out
}

/**
 * The child's longest continuous block of therapy (Max. bloc), in minutes: the one the coordinator set,
 * else the child's longest block in the base week, never below MIN_DEFAULT_BLOCK; so the app never makes
 * a block longer than the child already does. Undefined: none set and no base week (nothing to check).
 */
export function maxBlock(ctx: Ctx, childId: string): number | undefined {
  const set = ctx.children.get(childId)?.maxBlockMinutes
  if (set !== undefined) return set
  return ctx.longest && Math.max(MIN_DEFAULT_BLOCK, ctx.longest.get(childId) ?? 0)
}

/** The child's blocks that day: runs of back-to-back (or overlapping) sessions, each in start order. */
export function childBlocks(sessions: Session[], childId: string, day: number): Session[][] {
  const list = sessions.filter((s) => s.day === day && s.childIds.includes(childId)).sort((a, b) => a.start - b.start || a.end - b.end)
  const out: Session[][] = []
  let end = -1
  for (const s of list) {
    if (out.length && s.start <= end) (out.at(-1)!.push(s), (end = Math.max(end, s.end)))
    else (out.push([s]), (end = s.end))
  }
  return out
}

/** Minutes from the start of a block to its end. */
const span = (block: Session[]) => Math.max(...block.map((s) => s.end)) - block[0].start

/** A block of several sessions longer than the child's Max. bloc (one long session alone is just its length). */
const isLong = (block: Session[], cap: number | undefined) => cap !== undefined && block.length > 1 && span(block) > cap

/** Whether `s`, added to `others`, sits in a block longer than one of its children's Max. bloc. */
const longBlock = (s: Session, others: Session[], ctx: Ctx) =>
  s.childIds.some((c) => isLong(childBlocks([...others.filter((o) => o.id !== s.id), s], c, s.day).find((b) => b.includes(s))!, maxBlock(ctx, c)))

/**
 * Unique hard reason codes, in CODE_ORDER, that stop `s` from joining `others`. childLongBlock is among
 * them: only a warning in validate (a long block may already be in the week), but nothing new may make one.
 */
export function hardCodes(s: Session, others: Session[], ctx: Ctx, allowGroups = true): ReasonCode[] {
  const codes = new Set<ReasonCode>([
    ...sessionViolations(s, others, ctx, allowGroups).map((v) => v.code),
    ...capCodes(s, others, ctx),
  ])
  if (longBlock(s, others, ctx)) codes.add('childLongBlock')
  return CODE_ORDER.filter((c) => codes.has(c) && (isHard(c) || c === 'childLongBlock'))
}

/**
 * Checks a week against every constraint: blocked time, therapist overlap, child overlap,
 * child availability, child absences, compatibility, daily/weekly caps, children's daily maximum, forbidden groups,
 * child gaps over 30 minutes and blocks longer than a child's Max. bloc (both warnings only).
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
  }
  // A child's daily maximum: one violation per day over it, on that day's last session.
  for (const c of data.children) {
    if (c.dailyMaxMinutes === undefined) continue
    for (const day of DAYS) {
      const list = week.sessions.filter((s) => s.day === day && s.childIds.includes(c.id))
      if (childDayMinutes(list, c.id, day) > c.dailyMaxMinutes)
        out.push({ code: 'childDailyCap', sessionId: list.reduce((a, b) => (b.start > a.start ? b : a)).id, childId: c.id, day })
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
  // Long blocks: back-to-back sessions longer than the Max. bloc the coordinator set, on the block's last session.
  for (const c of data.children)
    for (const day of DAYS)
      for (const b of childBlocks(week.sessions, c.id, day))
        if (isLong(b, maxBlock(ctx, c.id))) out.push({ code: 'childLongBlock', sessionId: b.at(-1)!.id, childId: c.id, day })
  // Weekly targets: a child getting fewer hours than the coordinator set. Not tied to one session.
  for (const c of data.children)
    if (c.weeklyMinutes && childMinutes(week, c.id) < c.weeklyMinutes) out.push({ code: 'childHours', sessionId: '', childId: c.id })
  return out
}

/** Minutes of sessions the child has in the week. */
export const childMinutes = (week: Week, childId: string) =>
  week.sessions.filter((s) => s.childIds.includes(childId)).reduce((a, s) => a + s.end - s.start, 0)
