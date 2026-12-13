import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import type { Day, PlannerData, Proposal, ProposalItem, ReasonCode, Session, Therapist, Week } from '../model/types'
import { placedSessions, unpinned } from '../model/session'
import { keepImproving } from './accept'
import { therapistTotals } from './totals'
import { capCodes, context, hardCodes, isCompatible, maxBlock, overlaps, type Ctx } from './validate'

const MAX_GAP = 30
/** The furthest Optimizează moves a session that broke no rule, in minutes. */
const GENTLE_SHIFT = 60
/** Morning (0) or afternoon (1): Optimizează never moves a session across 13:00. */
const half = (s: Session) => (s.start < 13 * 60 ? 0 : 1)

/** Minutes between `s` and the nearest of `child`'s sessions that day, or null if it has none. */
function gapTo(child: string, s: Session, placed: Session[]): number | null {
  let best: number | null = null
  for (const o of placed) {
    if (o.day !== s.day || !o.childIds.includes(child)) continue
    const d = Math.max(0, s.start - o.end, o.start - s.end)
    if (best === null || d < best) best = d
  }
  return best
}

/** How far a re-placed session moved from its original slot: 0 same day and time, 1 same day, 2 another day. */
const shift = (s: Session, orig: Session) => (s.day !== orig.day ? 2 : s.start !== orig.start ? 1 : 0)

/**
 * hardCodes of `s` re-placing `orig`. At the original day and time the child's block is the one already
 * in the week, so a block over the child's Max. bloc there is no new one (as for waits, see isNear).
 */
const placeCodes = (s: Session, orig: Session, others: Session[], ctx: Ctx, allowGroups: boolean) => {
  const codes = hardCodes(s, others, ctx, allowGroups)
  return shift(s, orig) ? codes : codes.filter((c) => c !== 'childLongBlock')
}

/**
 * Whether `s`, re-placing `orig`, leaves no child waiting over MAX_GAP next to `others` (which must not hold
 * `s`): the brief forbids moving a session there. When repairing (Generează), at the original day and time
 * the child's day keeps its timing, so any wait there was already in the week and is no new one.
 */
const isNear = (s: Session, orig: Session, others: Session[], repair: boolean) =>
  (repair && shift(s, orig) === 0) || s.childIds.every((c) => (gapTo(c, s, others) ?? 0) <= MAX_GAP)

/**
 * Every slot the session could move to, best first. Repairing (Generează): the same day and time with
 * another compatible therapist, then another time that day (next to the child's other sessions), then
 * other days next to that day's sessions, then days the child does not come yet. Otherwise (Optimizează,
 * which shortens the waits after): the same day next to the child's other sessions, then the other days
 * the same way. Then the same again allowing approved groups (overlap with a compatible therapist's
 * session). `near` is false where a child would wait over MAX_GAP for it (see isNear); those come last.
 * A session moved off a day its child is absent keeps its therapist first, on whichever day they are free.
 */
function candidates(orig: Session, placed: Session[], ctx: Ctx, repair: boolean) {
  const dur = orig.end - orig.start
  const childAway = orig.childIds.some((c) => absentOn(ctx, c, orig.day))
  const rank = (id: string) => (id === orig.therapistId ? -1 : ctx.data.therapists.findIndex((t) => t.id === id))
  const list: { s: Session; allowGroups: boolean; near: boolean; key: number[] }[] = []
  for (const t of ctx.data.therapists) {
    if (!isCompatible({ therapistId: t.id, childIds: orig.childIds }, ctx)) continue
    for (const day of DAYS)
      for (let start = DAY_START; start + dur <= DAY_END; start += STEP) {
        // A placed copy is the generator's choice, never pinned (a pin can only come from unplaced here).
        const s: Session = { ...unpinned(orig), therapistId: t.id, day, start, end: start + dur }
        const gaps = orig.childIds.map((c) => gapTo(c, s, placed))
        const near = isNear(s, orig, placed, repair)
        const away = gaps.some((g) => g !== null) ? 0 : 1
        const gapSum = gaps.reduce<number>((a, g) => a + (g ?? 0), 0)
        const other = childAway && t.id !== orig.therapistId ? 1 : 0
        const key = repair
          ? [near ? 0 : 1, shift(s, orig), other, away, Math.abs(day - orig.day), day, gapSum, Math.abs(start - orig.start), rank(t.id), start]
          : [near ? 0 : 1, other, !near ? 3 : day === orig.day ? 0 : 1 + away, Math.abs(day - orig.day), day, gapSum, Math.abs(start - orig.start), rank(t.id), start]
        for (const allowGroups of [false, true]) list.push({ s, allowGroups, near, key: [allowGroups ? 1 : 0, ...key] })
      }
  }
  return list.sort((a, b) => cmp(a.key, b.key))
}

/**
 * What keeps `s` from every slot it could move to: the codes of its least-blocked candidate (a child
 * waiting over MAX_GAP counts as childWait), candidate order breaking ties. Its own slot is left out,
 * since why it had to move is already said.
 */
function blockers(s: Session, week: Session[], ctx: Ctx, repair: boolean): ReasonCode[] {
  let best: ReasonCode[] | undefined
  for (const c of candidates(s, week, ctx, repair)) {
    if (c.s.therapistId === s.therapistId && c.s.day === s.day && c.s.start === s.start) continue
    const codes = placeCodes(c.s, s, week, ctx, c.allowGroups)
    if (!c.near) codes.push('childWait')
    if (!best || codes.length < best.length) best = codes
  }
  return best ?? []
}

/** `reasons`, then the codes of `more` they do not hold yet; noFreeSlot when both are empty. */
const union = (reasons: ReasonCode[], more: ReasonCode[]): ReasonCode[] => {
  const all = [...new Set([...reasons, ...more])]
  return all.length ? all : ['noFreeSlot']
}

/** A gap over MAX_GAP (a warning) costs more than all the gap minutes a day can hold, so removing one comes first. */
const WARNING_COST = 10_000

/** A child's waiting on one day: every gap minute, plus WARNING_COST for each gap over MAX_GAP (as validate counts them). */
export function waitCost(child: string, day: number, sessions: Session[]): number {
  const list = sessions.filter((s) => s.day === day && s.childIds.includes(child)).sort((a, b) => a.start - b.start || a.end - b.end)
  let cost = 0
  let end = list[0]?.end ?? 0
  for (const s of list.slice(1)) {
    const gap = s.start - end
    if (gap > 0) cost += gap + (gap > MAX_GAP ? WARNING_COST : 0)
    end = Math.max(end, s.end)
  }
  return cost
}

/** Whether the child is marked absent that day. */
const absentOn = (ctx: Ctx, childId: string, day: Day) => !!ctx.data.childAbsences?.some((a) => a.childId === childId && a.day === day)

/** A session sharing its therapist's time with another one: an approved group, moved only as a whole (never here). */
export const inGroup = (s: Session, week: Session[]) =>
  week.some((o) => o !== s && o.therapistId === s.therapistId && o.day === s.day && overlaps(o, s))

/**
 * Moves sessions while that shortens the children's waiting between sessions: gaps over 30 minutes
 * first, then any gap (with `longOnly`, only to remove a gap over 30 minutes: shorter ones are rest).
 * Prefers the same day, the smallest shift and the same therapist; another day only where every child
 * of the session already comes, so no family gets an extra trip. Never into a block longer than a
 * child's Max. bloc (hardCodes). Pinned sessions and groups stay; `may` limits where a session goes,
 * and with `keep` it keeps its therapist. Returns a copy of `placed`, index for index.
 */
function closeGaps(placed: Session[], ctx: Ctx, movable: (i: number) => boolean, may: May, keep: boolean, longOnly: boolean): Session[] {
  const week = [...placed]
  // Each accepted move lowers the children's total waitCost, so the loop ends.
  for (let changed = true; changed; ) {
    changed = false
    week.forEach((s, i) => {
      if (!movable(i) || s.pinned || !ctx.therapists.has(s.therapistId) || inGroup(s, week)) return
      if (!s.childIds.some((c) => DAYS.some((d) => waitCost(c, d, week) > 0))) return
      const others = week.filter((_, j) => j !== i)
      const rank = (id: string) => (id === s.therapistId ? -1 : ctx.data.therapists.findIndex((t) => t.id === id))
      const therapists = ctx.data.therapists.filter((t) => (!keep || t.id === s.therapistId) && isCompatible({ therapistId: t.id, childIds: s.childIds }, ctx))
        .sort((a, b) => rank(a.id) - rank(b.id))
      const dur = s.end - s.start
      let best: { s: Session; key: number[] } | undefined
      for (const day of DAYS) {
        if (day !== s.day && !s.childIds.every((c) => others.some((o) => o.day === day && o.childIds.includes(c)))) continue
        const cost = (list: Session[]) =>
          s.childIds.reduce((a, c) => a + waitCost(c, s.day, list) + (day !== s.day ? waitCost(c, day, list) : 0), 0)
        const before = cost(week)
        for (let start = DAY_START; start + dur <= DAY_END; start += STEP) {
          if (day === s.day && start === s.start) continue
          const at = { ...s, day, start, end: start + dur }
          if (!may(i, at)) continue
          const delta = cost([...others, at]) - before
          // Another day is a bigger change for a family than a short wait: only to end a wait over MAX_GAP.
          // Gap minutes stay below WARNING_COST, so the long waits are the cost's multiples of it.
          const fewerLong = Math.floor((before + delta) / WARNING_COST) < Math.floor(before / WARNING_COST)
          if (delta >= 0 || ((longOnly || day !== s.day) && !fewerLong)) continue
          // Therapists in preference order: the first one free at this time is the best for it.
          const t = therapists.find((t) => !hardCodes({ ...at, therapistId: t.id }, others, ctx, false).length)
          if (!t) continue
          const key = [delta, day === s.day ? 0 : 1, Math.abs(start - s.start), rank(t.id)]
          if (!best || cmp(key, best.key) < 0) best = { s: { ...at, therapistId: t.id }, key }
        }
      }
      if (best) [week[i], changed] = [best.s, true]
    })
  }
  return week
}

/** Each item of `own` alone, then with each later one. */
const pairs = <T>(own: T[]): T[][] => own.flatMap((a, k) => [[a], ...own.slice(k + 1).map((b) => [a, b])])

/** Every way to pick one item from each list. */
const product = <T>(lists: T[][]): T[][] => lists.reduce<T[][]>((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]])

/**
 * Optimizează's next try at a wait over 30 minutes that closeGaps left: moves one or two of the child's
 * own sessions that day and, when one other child's session stands in the way (same therapist and time),
 * that session too (reason makeRoom). Every move stays within `may` (the gentle limits), keeps hard
 * rules and Max. bloc; the other session keeps its therapist, the child's own do with `keep`. Accepted
 * only if the child has fewer waits over 30 minutes that day and no child of a moved session waits
 * longer; less waiting first, then fewer and smaller moves. Pinned sessions and groups stay. Returns a
 * copy of `placed`, index for index, and the indices moved to make room.
 */
function makeRoom(placed: Session[], ctx: Ctx, movable: (i: number) => boolean, may: May, keep: boolean) {
  const week = [...placed]
  const room = new Set<number>()
  const free = (i: number) =>
    movable(i) && !week[i].pinned && week[i].childIds.length === 1 && ctx.therapists.has(week[i].therapistId) && !inGroup(week[i], week)
  /** Where session `i` may go within `may`, its own therapist first (the only one with `own`). */
  const slots = (i: number, own: boolean) => {
    const s = week[i]
    const ids = own ? [s.therapistId] : [s.therapistId, ...ctx.data.therapists.map((t) => t.id).filter((id) => id !== s.therapistId && isCompatible({ therapistId: id, childIds: s.childIds }, ctx))]
    const out: Session[] = []
    for (let start = DAY_START; start + s.end - s.start <= DAY_END; start += STEP)
      for (const therapistId of ids) {
        const at = { ...s, therapistId, start, end: start + s.end - s.start }
        if (start !== s.start && may(i, at)) out.push(at)
      }
    return out
  }
  const long = (c: string, day: number, list: Session[]) => Math.floor(waitCost(c, day, list) / WARNING_COST)
  // Each accepted change lowers the moved children's total waitCost and raises no one's, so the loop ends.
  for (let changed = true; changed; ) {
    changed = false
    for (const child of ctx.data.children)
      for (const day of DAYS) {
        const c = child.id
        if (!long(c, day, week)) continue
        const own = week.flatMap((s, i) => (s.day === day && s.childIds.includes(c) && free(i) ? [i] : []))
        let best: { moves: [number, Session][]; key: number[]; other?: number } | undefined
        for (const set of pairs(own))
          for (const tos of product(set.map((i) => slots(i, keep)))) {
            const mine = set.map((i, k): [number, Session] => [i, tos[k]])
            if (long(c, day, apply(week, mine)) >= long(c, day, week)) continue
            // Another child's session at a moved session's new slot with its therapist: at most one may make room.
            const inWay = week.flatMap((o, j) =>
              !set.includes(j) && tos.some((t) => t.therapistId === o.therapistId && t.day === o.day && overlaps(t, o)) ? [j] : [])
            if (inWay.length > 1 || (inWay.length && !free(inWay[0]))) continue
            const options = inWay.length ? slots(inWay[0], true).map((t): [number, Session][] => [...mine, [inWay[0], t]]) : [mine]
            for (const moves of options) {
              const next = apply(week, moves)
              if (moves.some(([i, t]) => hardCodes(t, next.filter((_, j) => j !== i), ctx, false).length)) continue
              const kids = [...new Set(moves.flatMap(([i]) => week[i].childIds))]
              if (kids.some((k) => waitCost(k, day, next) > waitCost(k, day, week))) continue
              const key = [kids.reduce((a, k) => a + waitCost(k, day, next), 0), moves.length, moves.reduce((a, [i, t]) => a + Math.abs(t.start - week[i].start), 0)]
              if (!best || cmp(key, best.key) < 0) best = { moves, key, other: inWay[0] }
            }
          }
        if (!best) continue
        for (const [i, t] of best.moves) week[i] = t
        if (best.other !== undefined) room.add(best.other)
        changed = true
      }
  }
  return { week, room }
}

/** `week` with each `[index, session]` of `moves` put in place. */
const apply = (week: Session[], moves: [number, Session][]) => {
  const out = [...week]
  for (const [i, s] of moves) out[i] = s
  return out
}

const cmp = (a: number[], b: number[]) => a.reduce((r, x, i) => r || x - b[i], 0)

/** Whether the improvement steps may move session `i` to `to`. */
type May = (i: number, to: Session) => boolean

/**
 * Joins back-to-back sessions of the same therapist, children, day and note into one longer session
 * (closing gaps often puts a child's two sessions with one therapist end to end), never past a child's
 * Max. bloc: a longer chain is joined in parts that fit. Pinned sessions stay as placed by hand.
 * Returns a copy of `placed`, index for index, where every session of a chain is the same merged object.
 */
function mergeRuns(placed: Session[], ctx: Ctx): Session[] {
  const week = [...placed]
  const key = (s: Session) => JSON.stringify([s.therapistId, s.day, [...s.childIds].sort(), s.note ?? ''])
  const groups = new Map<string, number[]>()
  week.forEach((s, i) => !s.pinned && groups.set(key(s), [...(groups.get(key(s)) ?? []), i]))
  for (const indices of groups.values()) {
    indices.sort((a, b) => week[a].start - week[b].start)
    let chain = [indices[0]]
    const flush = () => {
      if (chain.length < 2) return
      const merged = { ...week[chain[0]], end: week[chain.at(-1)!].end }
      for (const i of chain) week[i] = merged
    }
    for (const i of indices.slice(1)) {
      const cap = Math.min(...week[i].childIds.map((c) => maxBlock(ctx, c) ?? Infinity))
      if (week[i].start === week[chain.at(-1)!].end && week[i].end - week[chain[0]].start <= cap) chain.push(i)
      else (flush(), (chain = [i]))
    }
    flush()
  }
  return week
}

/**
 * Load cost of one therapist: minutes squared over the cap, for the week and for each day. Summed over
 * therapists it is lowest when everyone's minutes are proportional to their caps (contract hours) and
 * spread evenly over their days.
 */
function loadCost(sessions: Session[], t: Therapist): number {
  const totals = therapistTotals({ sessions }, t)
  return totals.week ** 2 / totals.weekCap + totals.days.reduce((a, m) => a + m ** 2 / totals.dayCap, 0)
}

/** The least a hand-over must narrow the gap between the two therapists' shares of their weekly cap, in points. */
const HANDOVER_MARGIN = 1

/**
 * Hands sessions to another compatible therapist at the same day and time while that lowers the total
 * load cost, so families keep their hours. A hand-over must also narrow the gap between the two
 * therapists' shares of their weekly cap by HANDOVER_MARGIN points: an even swap that only trades their
 * percentages is no move. Compatibility, blocks and caps limit who can take a session; pinned sessions
 * and groups (sessions sharing a therapist's time) stay. Returns a copy of `placed`, index for index.
 */
function rebalance(placed: Session[], ctx: Ctx): Session[] {
  const week = [...placed]
  const cost = (id: string) => loadCost(week.filter((s) => s.therapistId === id), ctx.therapists.get(id)!)
  const pct = (id: string) => {
    const x = therapistTotals({ sessions: week }, ctx.therapists.get(id)!)
    return (100 * x.week) / x.weekCap
  }
  // Each accepted move lowers the cost, so the loop ends; the epsilon keeps float noise from ping-ponging.
  for (let changed = true; changed; ) {
    changed = false
    week.forEach((s, i) => {
      if (s.pinned || !ctx.therapists.has(s.therapistId) || inGroup(s, week)) return
      const others = week.filter((_, j) => j !== i)
      let best: Session | undefined
      let bestDelta = -1e-9
      for (const t of ctx.data.therapists) {
        if (t.id === s.therapistId) continue
        const moved = { ...s, therapistId: t.id }
        if (placeCodes(moved, s, others, ctx, false).length) continue
        const before = cost(s.therapistId) + cost(t.id)
        const gap = Math.abs(pct(s.therapistId) - pct(t.id))
        week[i] = moved
        const delta = cost(s.therapistId) + cost(t.id) - before
        const narrower = Math.abs(pct(s.therapistId) - pct(t.id)) <= gap - HANDOVER_MARGIN
        week[i] = s
        if (delta < bestDelta && narrower) [best, bestDelta] = [moved, delta]
      }
      if (best) [week[i], changed] = [best, true]
    })
  }
  return week
}

/** How deep fill and improve look for a chain of re-placed sessions making room for each other. */
const CHAIN = 2

/**
 * Re-placed sessions, searched together. `week` holds the placed sessions (null where dropped) and `origin`
 * maps the index of each re-placed session to the session it re-places; both are updated in place.
 */
function replacer(week: (Session | null)[], origin: Map<number, Session>, ctx: Ctx, repair: boolean) {
  const near = (k: number, s: Session, list: Session[]) => isNear(s, origin.get(k)!, list.filter((o) => o !== s), repair)
  const longWaits = (s: Session, list: Session[]) => s.childIds.reduce((a, c) => a + Math.floor(waitCost(c, s.day, list) / WARNING_COST), 0)
  const snapshot = () => new Map(week.flatMap((s, j): [number, Session][] => (s ? [[j, s]] : [])))
  /** Day moves, then time moves, of the re-placed sessions in `state`: lower is better. */
  const cost = (state: Map<number, Session>) =>
    [...origin].reduce((a, [k, o]) => {
      const s = state.get(k)
      return s ? [a[0] + (shift(s, o) === 2 ? 1 : 0), a[1] + (shift(s, o) === 1 ? 1 : 0)] : a
    }, [0, 0])

  /** Slot checks one settle may spend: a deterministic bound on the chain search. */
  const BUDGET = 5_000
  let spent = 0

  /**
   * Every way, best first, to put session `idx` (re-placing `orig`) into `state` (index to session) in a
   * valid slot `pick` allows, moving up to `depth` other re-placed sessions to valid slots of their own to
   * make room. No rule breaks, every re-placed session stays near (see isNear), no child waits over 30
   * minutes more often, and without `groups` no group is formed.
   */
  function* options(idx: number, orig: Session, state: Map<number, Session>, depth: number, groups: boolean,
    chain: Set<number>, pick: (s: Session) => boolean): Generator<Map<number, Session>> {
    const now = [...state.values()]
    const list = candidates(orig, now, ctx, repair).filter((c) => (groups || !c.allowGroups) && pick(c.s))
    const ok = (s: Session, allowGroups: boolean, among: Session[]) =>
      ++spent <= BUDGET && !placeCodes(s, orig, among, ctx, allowGroups).length && isNear(s, orig, among, repair)
    for (const c of list) if (c.near && ok(c.s, c.allowGroups, now)) yield new Map(state).set(idx, c.s)
    if (!depth) return
    // Sessions that are not re-placed stay, so a slot they block is out at once.
    const fixed = [...state].filter(([j]) => !origin.has(j)).map(([, s]) => s)
    const movable = [...state.keys()].filter((j) => origin.has(j) && !chain.has(j)).sort((a, b) => a - b)
    for (const c of list) {
      if (spent > BUDGET) return
      if (placeCodes(c.s, orig, fixed, ctx, c.allowGroups).length) continue
      for (const j of movable) {
        const r = state.get(j)!
        if (r.day !== c.s.day || (r.therapistId !== c.s.therapistId && !r.childIds.some((x) => c.s.childIds.includes(x)))) continue
        const rest = new Map(state)
        rest.delete(j)
        if (!ok(c.s, c.allowGroups, [...rest.values()])) continue
        for (const next of options(j, origin.get(j)!, rest.set(idx, c.s), depth - 1, groups, new Set([...chain, idx]), () => true)) {
          const after = [...next.values()]
          if (longWaits(r, after) > longWaits(r, now)) continue
          // No re-placed session that was near becomes far (before the steps, the first pass may hold far ones).
          if (![...next].every(([k, s]) => !origin.has(k) || near(k, s, after) || (state.has(k) && !near(k, state.get(k)!, now)))) continue
          yield next
        }
      }
    }
  }

  /** The first of `options` that `accept` takes. */
  const settle = (idx: number, orig: Session, state: Map<number, Session>, groups: boolean, pick: (s: Session) => boolean = () => true,
    accept: (next: Map<number, Session>) => boolean = () => true) => {
    spent = 0
    for (const next of options(idx, orig, state, CHAIN, groups, new Set(), pick)) if (accept(next)) return next
  }

  return {
    /**
     * A second chance for the sessions the first pass left uncovered, in order: that pass places sessions
     * one by one, so a slot can stay held by a session it later dropped, or by a re-placed session that had
     * another slot just as valid. Returns the index in `week` of each filled session.
     */
    fill(todo: Session[]): Map<Session, number> {
      const out = new Map<Session, number>()
      for (const u of todo) {
        const idx = week.length
        const state = snapshot()
        origin.set(idx, u)
        const next = settle(idx, u, state, true)
        if (!next) {
          origin.delete(idx)
          continue
        }
        for (const [j, s] of next) week[j] = s
        out.set(u, idx)
      }
      return out
    },
    /**
     * Moves re-placed sessions back toward their original slot (same time with another therapist, else
     * the same day) where others make room, while that lowers the day moves, then the time moves, of all
     * of them together: so one shift does not push another out of its day.
     */
    improve() {
      for (let changed = true; changed; ) {
        changed = false
        for (const j of [...origin.keys()].sort((a, b) => a - b)) {
          const r = week[j]
          const o = origin.get(j)!
          if (!r || shift(r, o) === 0) continue
          const state = snapshot()
          const before = cost(state)
          const waits = longWaits(r, [...state.values()])
          state.delete(j)
          const closer = (s: Session) => shift(s, o) < shift(r, o)
          const better = (next: Map<number, Session>) => cmp(cost(next), before) < 0 && longWaits(r, [...next.values()]) <= waits
          // Approved groups stay a last resort: never formed to save a move, only kept by a session already in one.
          const next = settle(j, o, state, inGroup(r, [...state.values()]), closer, better)
          if (!next) continue
          for (const [k, s] of next) week[k] = s
          changed = true
        }
      }
    },
  }
}

export interface GenerateOptions {
  /** Optimizează: improve the whole week, not only the re-placed sessions. */
  optimize?: boolean
  /** With optimize (default true): no session changes therapist to improve the week (no balance hand-overs; waits with the same therapist). */
  keepTherapist?: boolean
}

/**
 * Keeps every pinned base session where it is, without checking it, and every other base session that
 * still fits next to them; re-places the rest, groups only as a last resort. Generează re-places them in
 * the coordinator's repair order: the same day and time with another compatible therapist, else another
 * time that day, another day last, all of them searched together (see replacer). Optimizează re-places
 * them next to the children's other sessions, since it shortens the waits after. Whatever cannot be
 * placed is returned as 'uncovered' with the reasons that blocked it. `base.unplaced` is retried too and
 * its items follow the base sessions' items, so nothing is dropped. A group session with a member absent
 * that day keeps its slot without them (shown as moved, from the whole group), and their part is
 * re-placed as an individual session: its item follows the group's. A group that fits nowhere whole is
 * split, last, into one session per child (reason groupSplit): one item per child, from the group, in
 * the group's place. Then shortens the children's gaps (see closeGaps), balances the therapists' load
 * (see rebalance) and, last, joins back-to-back sessions of the same children and therapist (see
 * mergeRuns): their items then share one session, so read the week with placedSessions().
 * Without `optimize` (Generează) those steps move only the re-placed sessions, never further from their
 * original slot and never to another therapist, nothing is balanced and nothing is merged: every session
 * that still fits is kept exactly as it is. With `optimize` (Optimizează) they improve the whole week,
 * gently: a session moves only to end a wait over 30 minutes, at most GENTLE_SHIFT minutes, the same day
 * and half of the day; with `keepTherapist` (the default) every session keeps its therapist while they
 * do. No step makes a new block longer than a child's Max. bloc. Deterministic, and
 * which base sessions stay does not depend on their order in the array.
 */
export function generate(base: Week, data: PlannerData, { optimize = false, keepTherapist = true }: GenerateOptions = {}): Proposal {
  // A child without a Max. bloc keeps the longest block they have in this week.
  const ctx = context(data, base.sessions)
  const placed: Session[] = []
  const items = new Map<Session, ProposalItem>()
  const toMove: { s: Session; reasons: ReasonCode[] }[] = []
  /** Index in `placed` of each re-placed session, to the session it re-places. */
  const origin = new Map<number, Session>()

  // A group keeps its slot without a member absent that day; that member's part is re-placed on its own.
  /** Each group that lost an absent member, to the group as it was. */
  const reduced = new Map<Session, Session>()
  const sessions = base.sessions.flatMap((s) => {
    const away = s.childIds.filter((c) => absentOn(ctx, c, s.day))
    if (s.pinned || !away.length || away.length === s.childIds.length) return [s]
    const rest = { ...s, childIds: s.childIds.filter((c) => !away.includes(c)) }
    reduced.set(rest, s)
    return [rest, ...away.map((c) => ({ ...s, id: `${s.id}-${c}`, childIds: [c] }))]
  })
  // Pinned sessions were placed by hand, so they stay even if they break a rule; the rest go around them.
  for (const s of sessions.filter((s) => s.pinned)) {
    placed.push(s)
    items.set(s, { session: s, status: 'kept', reasons: [] })
  }
  // Minutes each child spends with each therapist in the base week: a child's usual therapist has the most.
  const minutesWith = new Map<string, number>()
  for (const s of base.sessions)
    for (const c of s.childIds) minutesWith.set(`${c}|${s.therapistId}`, (minutesWith.get(`${c}|${s.therapistId}`) ?? 0) + s.end - s.start)
  const usual = (s: Session) =>
    s.childIds.reduce((a, c) => a + (ctx.children.get(c)?.dailyMaxMinutes === undefined ? 0 : (minutesWith.get(`${c}|${s.therapistId}`) ?? 0)), 0)
  const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  // Keep greedily, in an order that does not depend on the base array: by day, then (where a child's daily
  // maximum lets only some sessions stay) the sessions with the child's usual therapist, then the earlier
  // start. A session stays if it fits next to the ones already kept. A cap that only the pins push over
  // (e.g. "Plasează oricum") is the pins' doing, so it moves nothing that fit before.
  const free = sessions.filter((s) => !s.pinned)
  const order = [...free].sort((a, b) => a.day - b.day || usual(b) - usual(a) || a.start - b.start || a.end - b.end ||
    byText(a.therapistId, b.therapistId) || byText(a.id, b.id))
  const fits: Session[] = [...placed]
  const broken = new Map<Session, ReasonCode[]>()
  for (const s of order) {
    const caps = capCodes(s, fits.filter((p) => !p.pinned), ctx)
    // A block over a child's Max. bloc already in the week stays: only new ones are refused.
    const reasons = hardCodes(s, fits, ctx).filter((c) => (!['dailyCap', 'weeklyCap', 'childDailyCap'].includes(c) || caps.includes(c)) && c !== 'childLongBlock')
    if (reasons.length) broken.set(s, reasons)
    else fits.push(s)
  }
  // The rest of the steps see the sessions in base order.
  for (const s of free) {
    const reasons = broken.get(s)
    if (reasons) toMove.push({ s, reasons })
    else {
      placed.push(s)
      items.set(s, { session: s, status: 'kept', reasons: [] })
    }
  }
  // Sessions approved earlier as uncovered are retried after the base week, so they never displace it.
  const unplaced = base.unplaced ?? []
  for (const s of unplaced) toMove.push({ s, reasons: hardCodes(s, placed, ctx) })

  for (const { s, reasons } of toMove) {
    const found = candidates(s, placed, ctx, !optimize).find((c) => !placeCodes(c.s, s, placed, ctx, c.allowGroups).length)?.s
    if (found) {
      origin.set(placed.length, s)
      placed.push(found)
      items.set(s, { session: found, status: 'moved', from: s, reasons })
      continue
    }
    // Why it had to move first, then what blocks its best other slot.
    items.set(s, { session: s, status: 'uncovered', reasons: union(reasons, blockers(s, placed, ctx, !optimize)) })
  }

  // Repairing, the re-placed sessions are searched together, to stay as close to their original slots as they can.
  if (!optimize) {
    replacer(placed, origin, ctx, true).improve()
    for (const [i, s] of origin) items.set(s, { ...items.get(s)!, session: placed[i] })
  }
  // Repairing touches only what broke, so families are called only about real changes; shortening waits
  // never takes a re-placed session further from its original slot (another day is further than another
  // time). Repairing, a session keeps the therapist the search found: it changes therapist only where the
  // search needs it, and only Optimizează (without keepTherapist) evens out the load.
  // Optimizează is gentle: a session moves only to end a wait over 30 minutes, at most GENTLE_SHIFT minutes
  // from where it was, the same day and the same half of the day.
  const movable = (i: number) => optimize || origin.has(i)
  const may: May = optimize
    ? (i, to) => to.day === placed[i].day && Math.abs(to.start - placed[i].start) <= GENTLE_SHIFT && half(to) === half(placed[i])
    : (i, to) => !origin.has(i) || shift(to, origin.get(i)!) <= shift(placed[i], origin.get(i)!)
  const keep = !optimize || keepTherapist
  const gapless = closeGaps(placed, ctx, movable, may, keep, optimize)
  // Re-placed sessions are already next to their children's other sessions: only the others make room.
  const roomy = optimize ? makeRoom(gapless, ctx, (i) => !origin.has(i), may, keep) : { week: gapless, room: new Set<number>() }
  const balanced = keep ? roomy.week : rebalance(roomy.week, ctx)
  // The brief: a re-placed session never leaves a child waiting over 30 minutes. One that still does once
  // the waits were shortened is uncovered instead (dropping one can strand another, hence the loop).
  const dropped = new Set<number>()
  const far = (i: number) => !isNear(balanced[i], origin.get(i)!, balanced.filter((_, j) => j !== i && !dropped.has(j)), !optimize)
  for (let changed = true; changed; ) {
    changed = false
    for (const i of origin.keys()) if (!dropped.has(i) && far(i)) (dropped.add(i), (changed = true))
  }
  for (const i of dropped) origin.delete(i)
  // What the first pass left uncovered gets a second chance (see replacer).
  const final: (Session | null)[] = balanced.map((s, i) => (dropped.has(i) ? null : s))
  const todo = toMove.map((t) => t.s).filter((s) => items.get(s)!.status === 'uncovered' || dropped.has(placed.indexOf(items.get(s)!.session)))
  const search = replacer(final, origin, ctx, !optimize)
  const filled = search.fill(todo)
  const moveReasons = new Map(toMove.map((t) => [t.s, t.reasons]))
  // Last resort: a group that fits nowhere whole is split, and each child is re-placed on their own.
  /** Each split group, to its children's parts. */
  const splits = new Map<Session, Session[]>()
  for (const g of todo) {
    if (filled.has(g) || g.childIds.length < 2) continue
    const parts = g.childIds.map((c) => ({ ...unpinned(g), id: `${g.id}-${c}`, childIds: [c] }))
    const got = search.fill(parts)
    if (!got.size) continue
    splits.set(g, parts)
    for (const part of parts) {
      moveReasons.set(part, [...moveReasons.get(g)!, 'groupSplit'])
      // Set below: moved where it was filled, otherwise uncovered with its blockers.
      items.set(part, { session: part, status: 'uncovered', reasons: [] })
      const k = got.get(part)
      if (k !== undefined) filled.set(part, k)
    }
  }
  // Optimizează has moved sessions for shorter waits and balance since; pulling them back would undo that.
  if (!optimize) search.improve()
  const left = final.flatMap((s, i) => (s ? [i] : []))
  const merged: Session[] = []
  const kept = left.map((i) => final[i]!)
  ;(optimize ? mergeRuns(kept, ctx) : kept).forEach((m, k) => (merged[left[k]] = m))
  // A session can end up back where it was after others moved around it; that is no change.
  const same = (a: Session, b: Session) => a.day === b.day && a.start === b.start && a.end === b.end && a.therapistId === b.therapistId
  for (const [s, item] of items) {
    const k = filled.get(s)
    if (k !== undefined) {
      const why: ReasonCode[] = merged[k] !== final[k] ? ['merged'] : []
      items.set(s, { session: merged[k], status: 'moved', from: s, reasons: [...moveReasons.get(s)!, ...why] })
      continue
    }
    const i = placed.indexOf(item.session)
    if (dropped.has(i)) {
      items.set(s, { session: s, status: 'uncovered', reasons: [...item.reasons, 'childWait'] })
      continue
    }
    if (i < 0 || same(merged[i], placed[i])) continue
    const why: ReasonCode[] = []
    // A session the search moved again was simply re-placed again: the earlier steps' moves no longer show.
    if (final[i] === balanced[i]) {
      if (!same(gapless[i], placed[i]) || (!same(roomy.week[i], gapless[i]) && !roomy.room.has(i))) why.push('shortenGap')
      if (roomy.room.has(i)) why.push('makeRoom')
      if (!same(balanced[i], roomy.week[i])) why.push('balance')
    }
    if (merged[i] !== final[i]) why.push('merged')
    items.set(s, item.status === 'kept' ? { session: merged[i], status: 'moved', from: s, reasons: why } : { ...item, session: merged[i], reasons: [...item.reasons, ...why] })
  }

  // A split group shows as each child moved from the group; one child that still fits nowhere is uncovered.
  const week = placedSessions([...items.values()])
  for (const [g, parts] of splits)
    for (const part of parts) {
      const item = items.get(part)!
      items.set(part, item.status === 'moved'
        ? { ...item, from: reduced.get(g) ?? g }
        : { session: part, status: 'uncovered', reasons: union(moveReasons.get(part)!, blockers(part, week, ctx, !optimize)) })
    }
  // A group that lost an absent member changed, even where it kept its slot.
  for (const [r, g] of reduced) {
    const item = items.get(r)!
    if (item.status === 'kept') items.set(r, { session: r, status: 'moved', from: g, reasons: ['childAbsent'] })
    else if (item.status === 'moved') items.set(r, { ...item, from: g })
  }
  const out = [...sessions, ...unplaced].flatMap((s) => splits.get(s)?.map((p) => items.get(p)!) ?? [items.get(s)!])
  // Per-child approval: each child's changes must improve the week alone, or a later run would undo them.
  return optimize ? keepImproving(base.sessions, out, data, (w) => optimizeCost(w, ctx, keep)) : out
}

/** What Optimizează lowers: every child's waiting (see waitCost) and, when therapists may change, their load (see loadCost). */
function optimizeCost(week: Session[], ctx: Ctx, keep: boolean): number {
  let cost = 0
  for (const c of ctx.data.children) for (const d of DAYS) cost += waitCost(c.id, d, week)
  if (!keep) for (const t of ctx.data.therapists) cost += loadCost(week.filter((s) => s.therapistId === t.id), t)
  return cost
}
