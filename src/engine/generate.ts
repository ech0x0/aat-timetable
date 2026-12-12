import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import type { PlannerData, Proposal, ProposalItem, ReasonCode, Session, Therapist, Week } from '../model/types'
import { unpinned } from '../model/session'
import { therapistTotals } from './totals'
import { CODE_ORDER, context, hardCodes, isCompatible, overlaps, type Ctx } from './validate'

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

/**
 * Every slot the session could move to, best first: same day next to the child's other sessions,
 * then other days next to that day's sessions, then anywhere within the day; then the same three
 * tiers again allowing approved groups (overlap with a compatible therapist's session).
 */
function candidates(orig: Session, placed: Session[], ctx: Ctx) {
  const dur = orig.end - orig.start
  const rank = (id: string) => (id === orig.therapistId ? -1 : ctx.data.therapists.findIndex((t) => t.id === id))
  const list: { s: Session; allowGroups: boolean; key: number[] }[] = []
  for (const t of ctx.data.therapists) {
    if (!isCompatible({ therapistId: t.id, childIds: orig.childIds }, ctx)) continue
    for (const day of DAYS)
      for (let start = DAY_START; start + dur <= DAY_END; start += STEP) {
        // A placed copy is the generator's choice, never pinned (a pin can only come from unplaced here).
        const s: Session = { ...unpinned(orig), therapistId: t.id, day, start, end: start + dur }
        const gaps = orig.childIds.map((c) => gapTo(c, s, placed))
        const near = gaps.every((g) => g === null || g <= MAX_GAP)
        const tier = day === orig.day && near ? 0 : near && gaps.some((g) => g !== null) ? 1 : 2
        const gapSum = gaps.reduce<number>((a, g) => a + (g ?? 0), 0)
        const key = [tier, Math.abs(day - orig.day), day, gapSum, Math.abs(start - orig.start), rank(t.id), start]
        for (const allowGroups of [false, true]) list.push({ s, allowGroups, key: [allowGroups ? 1 : 0, ...key] })
      }
  }
  const cmp = (a: number[], b: number[]) => a.reduce((r, x, i) => r || x - b[i], 0)
  return list.sort((a, b) => cmp(a.key, b.key))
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
function rebalance(placed: Session[], ctx: Ctx): Session[] {
  const week = [...placed]
  const cost = (id: string) => loadCost(week.filter((s) => s.therapistId === id), ctx.therapists.get(id)!)
  // Each accepted move lowers the cost, so the loop ends; the epsilon keeps float noise from ping-ponging.
  for (let changed = true; changed; ) {
    changed = false
    week.forEach((s, i) => {
      if (s.pinned || !ctx.therapists.has(s.therapistId)) return
      if (week.some((o) => o !== s && o.therapistId === s.therapistId && o.day === s.day && overlaps(o, s))) return
      const others = week.filter((_, j) => j !== i)
      let best: Session | undefined
      let bestDelta = -1e-9
      for (const t of ctx.data.therapists) {
        if (t.id === s.therapistId) continue
        const moved = { ...s, therapistId: t.id }
        if (hardCodes(moved, others, ctx, false).length) continue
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

/**
 * Keeps every pinned base session where it is, without checking it, and every other base session that
 * still fits next to them; re-places the rest (same day first,
 * then other days, groups only as a last resort). Whatever cannot be placed is returned as
 * 'uncovered' with the reasons that blocked it. `base.unplaced` is retried too and its items follow
 * the base sessions' items, so nothing is dropped. Then balances the therapists' load (see rebalance).
 * Deterministic.
 */
export function generate(base: Week, data: PlannerData): Proposal {
  const ctx = context(data)
  const placed: Session[] = []
  const items = new Map<Session, ProposalItem>()
  const toMove: { s: Session; reasons: ReasonCode[] }[] = []

  // Pinned sessions were placed by hand, so they stay even if they break a rule; the rest go around them.
  for (const s of base.sessions.filter((s) => s.pinned)) {
    placed.push(s)
    items.set(s, { session: s, status: 'kept', reasons: [] })
  }
  // Keep greedily in base order: a session stays if it fits next to the ones already kept.
  for (const s of base.sessions.filter((s) => !s.pinned)) {
    const reasons = hardCodes(s, placed, ctx)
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
    for (const c of candidates(s, placed, ctx)) {
      const codes = hardCodes(c.s, placed, ctx, c.allowGroups)
      if (!codes.length) {
        found = c.s
        break
      }
      for (const code of codes) counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    if (found) {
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

  const balanced = rebalance(placed, ctx)
  for (const [s, item] of items) {
    const i = placed.indexOf(item.session)
    if (i < 0 || balanced[i] === placed[i]) continue
    items.set(s, item.status === 'kept' ? { session: balanced[i], status: 'moved', from: s, reasons: ['balance'] } : { ...item, session: balanced[i] })
  }

  return [...base.sessions, ...unplaced].map((s) => items.get(s)!)
}
