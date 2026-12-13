import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import type { Day, PlannerData, Proposal, ProposalItem, ReasonCode, Session, Therapist, Week } from '../model/types'
import { unpinned } from '../model/session'
import { pauseOk } from './pauses'
import { therapistTotals } from './totals'
import { capCodes, CODE_ORDER, context, hardCodes, isCompatible, overlaps, type Ctx } from './validate'

const MAX_GAP = 30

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
 */
function candidates(orig: Session, placed: Session[], ctx: Ctx, repair: boolean) {
  const dur = orig.end - orig.start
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
        const key = repair
          ? [near ? 0 : 1, shift(s, orig), away, Math.abs(day - orig.day), day, gapSum, Math.abs(start - orig.start), rank(t.id), start]
          : [!near ? 3 : day === orig.day ? 0 : 1 + away, Math.abs(day - orig.day), day, gapSum, Math.abs(start - orig.start), rank(t.id), start]
        for (const allowGroups of [false, true]) list.push({ s, allowGroups, near, key: [allowGroups ? 1 : 0, ...key] })
      }
  }
  return list.sort((a, b) => cmp(a.key, b.key))
}

/** A gap over MAX_GAP (a warning) costs more than all the gap minutes a day can hold, so removing one comes first. */
const WARNING_COST = 10_000

/** A child's waiting on one day: every gap minute, plus WARNING_COST for each gap over MAX_GAP (as validate counts them). */
function waitCost(child: string, day: number, sessions: Session[]): number {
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

/** How many of the given therapist-days (deduplicated) lack the pause they need in `week` (see pauseOk). */
function missingPauses(week: Session[], days: [string, Day][], ctx: Ctx): number {
  const seen = new Set<string>()
  let n = 0
  for (const [t, d] of days) {
    if (seen.has(`${t}|${d}`)) continue
    seen.add(`${t}|${d}`)
    if (!pauseOk(t, d, week.filter((s) => s.therapistId === t && s.day === d), ctx.data)) n++
  }
  return n
}

/** A session sharing its therapist's time with another one: an approved group, moved only as a whole (never here). */
const inGroup = (s: Session, week: Session[]) =>
  week.some((o) => o !== s && o.therapistId === s.therapistId && o.day === s.day && overlaps(o, s))

/**
 * Moves sessions while that shortens the children's waiting between sessions: gaps over 30 minutes
 * first, then any gap. Prefers the same day, the smallest shift and the same therapist; another day
 * only where every child of the session already comes, so no family gets an extra trip. Pinned
 * sessions and groups stay; `may` limits where a session goes, and with `keep` it keeps its therapist.
 * Returns a copy of `placed`, index for index.
 */
function closeGaps(placed: Session[], ctx: Ctx, movable: (i: number) => boolean, may: May, keep: boolean): Session[] {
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
          if (delta >= 0) continue
          // Therapists in preference order: the first one free at this time is the best for it.
          const t = therapists.find((t) => !hardCodes({ ...at, therapistId: t.id }, others, ctx, false).length)
          if (!t) continue
          const moved = { ...at, therapistId: t.id }
          // Among equally short waits, the move that leaves therapists their pauses.
          const days: [string, Day][] = [[s.therapistId, s.day], [t.id, day]]
          const pauses = missingPauses([...others, moved], days, ctx) - missingPauses(week, days, ctx)
          // A therapist's break is worth more than a wait of 30 minutes or less: only a too-long wait may cost one.
          if (pauses > 0 && delta > -WARNING_COST) continue
          const key = [delta, pauses, day === s.day ? 0 : 1, Math.abs(start - s.start), rank(t.id)]
          if (!best || cmp(key, best.key) < 0) best = { s: moved, key }
        }
      }
      if (best) [week[i], changed] = [best.s, true]
    })
  }
  return week
}

const cmp = (a: number[], b: number[]) => a.reduce((r, x, i) => r || x - b[i], 0)

/** Whether the improvement steps may move session `i` to `to`. */
type May = (i: number, to: Session) => boolean

/**
 * Last, the therapists' pauses (see pauseOk): for each day still missing one, moves one of its sessions,
 * to another therapist at the same time first, else to another time, so the pause fits. A move counts
 * only if no child waits longer and no other therapist-day loses its pause; rules stay unbroken and
 * nothing is uncovered, since only placed sessions move. Pinned sessions and groups stay; `may` limits
 * where a session goes, and with `keep` it keeps its therapist. Days where no such move exists keep the
 * noPause warning. Returns a copy of `placed`, index for index.
 */
function makePauses(placed: Session[], ctx: Ctx, movable: (i: number) => boolean, may: May, keep: boolean): Session[] {
  const week = [...placed]
  const rank = (s: Session, id: string) => (id === s.therapistId ? -1 : ctx.data.therapists.findIndex((t) => t.id === id))
  // Each accepted move lowers the number of days missing a pause, so the loop ends.
  for (let changed = true; changed; ) {
    changed = false
    for (const th of ctx.data.therapists)
      for (const day of DAYS) {
        if (!missingPauses(week, [[th.id, day]], ctx)) continue
        let best: { i: number; s: Session; key: number[] } | undefined
        week.forEach((s, i) => {
          if (!movable(i) || s.therapistId !== th.id || s.day !== day || s.pinned || inGroup(s, week)) return
          const others = week.filter((_, j) => j !== i)
          const dur = s.end - s.start
          for (const d of DAYS) {
            // Another day only where every child of the session already comes, as in closeGaps.
            if (d !== day && !s.childIds.every((c) => others.some((o) => o.day === d && o.childIds.includes(c)))) continue
            const wait = (list: Session[]) => s.childIds.reduce((a, c) => a + waitCost(c, day, list) + (d !== day ? waitCost(c, d, list) : 0), 0)
            const waitBefore = wait(week)
            for (let start = DAY_START; start + dur <= DAY_END; start += STEP)
              for (const t of ctx.data.therapists) {
                if (t.id === s.therapistId && d === day && start === s.start) continue
                if ((keep && t.id !== s.therapistId) || !isCompatible({ therapistId: t.id, childIds: s.childIds }, ctx)) continue
                const moved = { ...s, therapistId: t.id, day: d, start, end: start + dur }
                if (!may(i, moved)) continue
                const after = [...others, moved]
                const days: [string, Day][] = [[th.id, day], [t.id, d]]
                if (missingPauses(after, days, ctx) >= missingPauses(week, days, ctx)) continue
                const waitDelta = wait(after) - waitBefore
                if (waitDelta > 0) continue
                const key = [waitDelta, d === day ? 0 : 1, Math.abs(start - s.start), rank(s, t.id)]
                if (best && cmp(key, best.key) >= 0) continue
                if (hardCodes(moved, others, ctx, false).length) continue
                best = { i, s: moved, key }
              }
          }
        })
        if (best) [week[best.i], changed] = [best.s, true]
      }
  }
  return week
}

/**
 * Joins back-to-back sessions of the same therapist, children, day and note into one longer session
 * (closing gaps often puts a child's two sessions with one therapist end to end). Pinned sessions stay
 * as placed by hand. Returns a copy of `placed`, index for index, where every session of a chain is
 * the same merged object.
 */
function mergeRuns(placed: Session[]): Session[] {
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
      if (week[i].start === week[chain.at(-1)!].end) chain.push(i)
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

/**
 * Hands sessions to another compatible therapist at the same day and time while that lowers the total
 * load cost, so families keep their hours. Compatibility, blocks and caps limit who can take a session;
 * pinned sessions and groups (sessions sharing a therapist's time) stay. Returns a copy of `placed`,
 * index for index.
 */
function rebalance(placed: Session[], ctx: Ctx, movable: (i: number) => boolean): Session[] {
  const week = [...placed]
  const cost = (id: string) => loadCost(week.filter((s) => s.therapistId === id), ctx.therapists.get(id)!)
  // Each accepted move lowers the cost, so the loop ends; the epsilon keeps float noise from ping-ponging.
  for (let changed = true; changed; ) {
    changed = false
    week.forEach((s, i) => {
      if (!movable(i) || s.pinned || !ctx.therapists.has(s.therapistId)) return
      if (inGroup(s, week)) return
      const others = week.filter((_, j) => j !== i)
      let best: Session | undefined
      let bestDelta = -1e-9
      for (const t of ctx.data.therapists) {
        if (t.id === s.therapistId) continue
        const moved = { ...s, therapistId: t.id }
        if (hardCodes(moved, others, ctx, false).length) continue
        // Balance never costs a therapist their pause.
        const days: [string, Day][] = [[s.therapistId, s.day], [t.id, s.day]]
        if (missingPauses([...others, moved], days, ctx) > missingPauses(week, days, ctx)) continue
        const before = cost(s.therapistId) + cost(t.id)
        week[i] = moved
        const delta = cost(s.therapistId) + cost(t.id) - before
        week[i] = s
        if (delta < bestDelta) [best, bestDelta] = [moved, delta]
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
  const costsPause = (s: Session, list: Session[]) => missingPauses([...list, s], [[s.therapistId, s.day]], ctx) > missingPauses(list, [[s.therapistId, s.day]], ctx)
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
   * minutes more often, with `strict` no therapist loses a pause, and without `groups` no group is formed.
   */
  function* options(idx: number, orig: Session, state: Map<number, Session>, depth: number, strict: boolean, groups: boolean,
    chain: Set<number>, pick: (s: Session) => boolean): Generator<Map<number, Session>> {
    const now = [...state.values()]
    const list = candidates(orig, now, ctx, repair).filter((c) => (groups || !c.allowGroups) && pick(c.s))
    const ok = (s: Session, allowGroups: boolean, among: Session[]) =>
      ++spent <= BUDGET && !hardCodes(s, among, ctx, allowGroups).length && isNear(s, orig, among, repair) && !(strict && costsPause(s, among))
    for (const c of list) if (c.near && ok(c.s, c.allowGroups, now)) yield new Map(state).set(idx, c.s)
    if (!depth) return
    // Sessions that are not re-placed stay, so a slot they block is out at once.
    const fixed = [...state].filter(([j]) => !origin.has(j)).map(([, s]) => s)
    const movable = [...state.keys()].filter((j) => origin.has(j) && !chain.has(j)).sort((a, b) => a - b)
    for (const c of list) {
      if (spent > BUDGET) return
      if (hardCodes(c.s, fixed, ctx, c.allowGroups).length) continue
      for (const j of movable) {
        const r = state.get(j)!
        if (r.day !== c.s.day || (r.therapistId !== c.s.therapistId && !r.childIds.some((x) => c.s.childIds.includes(x)))) continue
        const rest = new Map(state)
        rest.delete(j)
        if (!ok(c.s, c.allowGroups, [...rest.values()])) continue
        for (const next of options(j, origin.get(j)!, rest.set(idx, c.s), depth - 1, strict, groups, new Set([...chain, idx]), () => true)) {
          const after = [...next.values()]
          if (longWaits(r, after) > longWaits(r, now)) continue
          // No re-placed session that was near becomes far (before the steps, the first pass may hold far ones).
          if (![...next].every(([k, s]) => !origin.has(k) || near(k, s, after) || (state.has(k) && !near(k, state.get(k)!, now)))) continue
          yield next
        }
      }
    }
  }

  /** The first of `options` that `accept` takes, pause-neutral ones first. */
  const settle = (idx: number, orig: Session, state: Map<number, Session>, groups: boolean, pick: (s: Session) => boolean = () => true,
    accept: (next: Map<number, Session>) => boolean = () => true) => {
    for (const strict of [true, false]) {
      spent = 0
      for (const next of options(idx, orig, state, CHAIN, strict, groups, new Set(), pick)) if (accept(next)) return next
    }
  }

  return {
    /**
     * A second chance for the sessions the first pass left uncovered, in order: that pass places sessions
     * one by one, so a slot can stay held by a session it later dropped, or by a re-placed session that had
     * another slot just as valid. Pause-neutral first: pauses never leave a session uncovered. Returns the
     * index in `week` of each filled session.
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
     * of them together: so one shift does not push another out of its day. The coordinator's repair order
     * comes before a therapist's pause (a warning), but a pause-neutral way first.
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
  /** With optimize (default true): no session changes therapist to improve the week (no balance hand-overs; waits and pauses with the same therapist). */
  keepTherapist?: boolean
}

/**
 * Keeps every pinned base session where it is, without checking it, and every other base session that
 * still fits next to them; re-places the rest, groups only as a last resort. Generează re-places them in
 * the coordinator's repair order: the same day and time with another compatible therapist, else another
 * time that day, another day last, all of them searched together (see replacer). Optimizează re-places
 * them next to the children's other sessions, since it shortens the waits after. Whatever cannot be
 * placed is returned as 'uncovered' with the reasons that blocked it. `base.unplaced` is retried too and
 * its items follow the base sessions' items, so nothing is dropped. Then shortens the children's gaps (see
 * closeGaps), balances the therapists' load (see rebalance), makes room for their pauses where that costs
 * nothing else (see makePauses) and, last, joins back-to-back sessions of the same children and therapist
 * (see mergeRuns): their items then share one session, so read the week with placedSessions().
 * Without `optimize` (Generează) those steps move only the re-placed sessions, never further from their
 * original slot, and nothing is merged: every session that still fits is kept exactly as it is. With
 * `optimize` (Optimizează) they improve the whole week; with `keepTherapist` (the default) every session
 * keeps its therapist while they do. Deterministic.
 */
export function generate(base: Week, data: PlannerData, { optimize = false, keepTherapist = true }: GenerateOptions = {}): Proposal {
  const ctx = context(data)
  const placed: Session[] = []
  const items = new Map<Session, ProposalItem>()
  const toMove: { s: Session; reasons: ReasonCode[] }[] = []
  /** Index in `placed` of each re-placed session, to the session it re-places. */
  const origin = new Map<number, Session>()

  // Pinned sessions were placed by hand, so they stay even if they break a rule; the rest go around them.
  for (const s of base.sessions.filter((s) => s.pinned)) {
    placed.push(s)
    items.set(s, { session: s, status: 'kept', reasons: [] })
  }
  // Keep greedily in base order: a session stays if it fits next to the ones already kept. A cap that
  // only the pins push over (e.g. "Plasează oricum") is the pins' doing, so it moves nothing that fit before.
  for (const s of base.sessions.filter((s) => !s.pinned)) {
    const caps = capCodes(s, placed.filter((p) => !p.pinned), ctx)
    const reasons = hardCodes(s, placed, ctx).filter((c) => (c !== 'dailyCap' && c !== 'weeklyCap') || caps.includes(c))
    if (reasons.length) toMove.push({ s, reasons })
    else {
      placed.push(s)
      items.set(s, { session: s, status: 'kept', reasons: [] })
    }
  }
  // Sessions approved earlier as uncovered are retried after the base week, so they never displace it.
  const unplaced = base.unplaced ?? []
  for (const s of unplaced) toMove.push({ s, reasons: hardCodes(s, placed, ctx) })

  for (const { s, reasons } of toMove) {
    const counts = new Map<ReasonCode, number>()
    let found: Session | undefined
    const list = candidates(s, placed, ctx, !optimize)
    for (const [n, c] of list.entries()) {
      const codes = hardCodes(c.s, placed, ctx, c.allowGroups)
      if (!codes.length) {
        // Among slots as close to the original (same groups rule, wait and shift), one that leaves the
        // therapist their pause: the steps after may not move it to another time to make one.
        const like = list.slice(n).filter((d) => cmp(d.key.slice(0, 3), c.key.slice(0, 3)) === 0)
        const pauseOk = (x: Session) => missingPauses([...placed, x], [[x.therapistId, x.day]], ctx) <= missingPauses(placed, [[x.therapistId, x.day]], ctx)
        found = (optimize || pauseOk(c.s) ? c : like.find((d) => pauseOk(d.s) && !hardCodes(d.s, placed, ctx, d.allowGroups).length) ?? c).s
        break
      }
      for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    if (found) {
      origin.set(placed.length, s)
      placed.push(found)
      items.set(s, { session: found, status: 'moved', from: s, reasons })
      continue
    }
    // Why it had to move first, then what blocked the candidates, most frequent first.
    if (!isCompatible(s, ctx)) counts.set('incompatible', Infinity)
    const blockers = [...counts.keys()]
      .filter((c) => !reasons.includes(c))
      .sort((a, b) => counts.get(b)! - counts.get(a)! || CODE_ORDER.indexOf(a) - CODE_ORDER.indexOf(b))
    const all = [...reasons, ...blockers]
    items.set(s, { session: s, status: 'uncovered', reasons: all.length ? all : ['noFreeSlot'] })
  }

  // Repairing, the re-placed sessions are searched together, to stay as close to their original slots as they can.
  if (!optimize) {
    replacer(placed, origin, ctx, true).improve()
    for (const [i, s] of origin) items.set(s, { ...items.get(s)!, session: placed[i] })
  }
  // Repairing touches only what broke, so families are called only about real changes; shortening waits
  // never takes a re-placed session further from its original slot (another day is further than another
  // time). A therapist's pause may (PLAN: one session moves to make it), except that a session re-placed
  // at its own time keeps it: another therapist then is the repair the coordinator asked for first.
  const movable = (i: number) => optimize || origin.has(i)
  const may: May = (i, to) => optimize || !origin.has(i) || shift(to, origin.get(i)!) <= shift(placed[i], origin.get(i)!)
  const mayPause: May = (i, to) => optimize || !origin.has(i) || shift(placed[i], origin.get(i)!) > 0 || shift(to, origin.get(i)!) === 0
  const keep = optimize && keepTherapist
  const gapless = closeGaps(placed, ctx, movable, may, keep)
  const balanced = keep ? gapless : rebalance(gapless, ctx, movable)
  const paused = makePauses(balanced, ctx, movable, mayPause, keep)
  // The brief: a re-placed session never leaves a child waiting over 30 minutes. One that still does once
  // the waits were shortened is uncovered instead (dropping one can strand another, hence the loop).
  const dropped = new Set<number>()
  const far = (i: number) => !isNear(paused[i], origin.get(i)!, paused.filter((_, j) => j !== i && !dropped.has(j)), !optimize)
  for (let changed = true; changed; ) {
    changed = false
    for (const i of origin.keys()) if (!dropped.has(i) && far(i)) (dropped.add(i), (changed = true))
  }
  for (const i of dropped) origin.delete(i)
  // What the first pass left uncovered gets a second chance (see replacer).
  const final: (Session | null)[] = paused.map((s, i) => (dropped.has(i) ? null : s))
  const todo = toMove.map((t) => t.s).filter((s) => items.get(s)!.status === 'uncovered' || dropped.has(placed.indexOf(items.get(s)!.session)))
  const search = replacer(final, origin, ctx, !optimize)
  const filled = search.fill(todo)
  // Optimizează has moved sessions for shorter waits, balance and pauses since; pulling them back would undo that.
  if (!optimize) search.improve()
  const left = final.flatMap((s, i) => (s ? [i] : []))
  // A filled session may take a pause that moving a re-placed session (any, with optimize) gives back.
  const repaused: Session[] = []
  makePauses(left.map((i) => final[i]!), ctx, (k) => optimize || origin.has(left[k]), (k, to) => mayPause(left[k], to), keep)
    .forEach((m, k) => (repaused[left[k]] = m))
  const merged: Session[] = []
  const kept = left.map((i) => repaused[i])
  ;(optimize ? mergeRuns(kept) : kept).forEach((m, k) => (merged[left[k]] = m))
  // A session can end up back where it was after others moved around it; that is no change.
  const same = (a: Session, b: Session) => a.day === b.day && a.start === b.start && a.end === b.end && a.therapistId === b.therapistId
  const moveReasons = new Map(toMove.map((t) => [t.s, t.reasons]))
  for (const [s, item] of items) {
    const k = filled.get(s)
    if (k !== undefined) {
      const why: ReasonCode[] = [...(repaused[k] !== final[k] ? ['noPause' as const] : []), ...(merged[k] !== repaused[k] ? ['merged' as const] : [])]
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
    if (final[i] === paused[i]) {
      if (!same(gapless[i], placed[i])) why.push('shortenGap')
      if (!same(balanced[i], gapless[i])) why.push('balance')
      if (!same(paused[i], balanced[i])) why.push('noPause')
    }
    if (repaused[i] !== final[i] && !why.includes('noPause')) why.push('noPause')
    if (merged[i] !== repaused[i]) why.push('merged')
    items.set(s, item.status === 'kept' ? { session: merged[i], status: 'moved', from: s, reasons: why } : { ...item, session: merged[i], reasons: [...item.reasons, ...why] })
  }

  return [...base.sessions, ...unplaced].map((s) => items.get(s)!)
}
