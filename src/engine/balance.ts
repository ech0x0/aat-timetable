import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import { placedSessions } from '../model/session'
import type { PlannerData, Proposal, ProposalItem, ReasonCode, Session, Therapist, Week } from '../model/types'
import { keepImproving } from './accept'
import { generate, inGroup } from './generate'
import { therapistTotals } from './totals'
import { context, hardCodes, isCompatible, maxBlock, overlaps, type Ctx } from './validate'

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

/** Weight of one hour of a therapist's day spread (squared) against one share point off the mean (squared). */
const SPREAD_WEIGHT = 8
const MAX_GAP = 30
/** 30-minute slots in a day. */
const SLOTS = (DAY_END - DAY_START) / STEP

// The cost Echilibrează lowers, in imbalance units (one share point off the mean, squared). Warnings come
// first, whatever the rest; then the children's hours and waiting; then the balance; then the changes.
/** One warning: a wait over 30 minutes, a block over Max. bloc, a child under their weekly hours. */
const WARNING = 1e7
/** Per minute a child is under their weekly hours. */
const SHORT_MINUTE = 1000
/** Per minute of waiting a child has on a day beyond what they had there in the base week. */
const WAIT_MINUTE = 100
/** Per changed session, plus per 30 minutes shifted or added. */
const CHANGE = 5
/** A new therapist: a therapist change must pay for itself, so an even swap is never made. More if unfamiliar. */
const THERAPIST = 10
const UNFAMILIAR = 10
const OTHER_DAY = 3

/** The search: at most ROUNDS rounds of kicks (random moves, then a descent), sessions kicked per round, make-room tries per step. */
const ROUNDS = 20
/** Rounds in a row without a better week after which the search stops. */
const IDLE = 4
const KICK = 4
const ROOM_TRIES = 20
const SEED = 0x5eed
const EPS = 1e-6

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0)

/** A therapist's day spread: their longest day minus their shortest, counting only days they work, in minutes. */
export const spread = (days: number[]) => {
  let [lo, hi] = [Infinity, 0]
  for (const m of days) if (m > 0) [lo, hi] = [Math.min(lo, m), Math.max(hi, m)]
  return hi ? hi - lo : 0
}

/**
 * The imbalance Echilibrează lowers: how far each therapist's share of their weekly cap is from the
 * team's mean (in percentage points, squared), plus each therapist's day spread (in hours, squared,
 * times SPREAD_WEIGHT). `minutes` maps each therapist to their minutes per day.
 */
function imbalance(minutes: Map<string, number[]>, caps: Map<string, number>): number {
  // Plain loops: this runs for every move the search weighs.
  let [n, total, squares, spreads] = [0, 0, 0, 0]
  for (const [id, days] of minutes) {
    const share = (100 * sum(days)) / caps.get(id)!
    n++
    total += share
    squares += share * share
    spreads += (spread(days) / 60) ** 2
  }
  return squares - (total * total) / n + SPREAD_WEIGHT * spreads
}

/** One child's day: waits over 30 minutes, gap minutes, blocks over Max. bloc and their minutes over it. */
interface DayStats {
  gaps: number
  gapMinutes: number
  blocks: number
  excess: number
}

/** DayStats of a child's sessions that day, `cap` being their Max. bloc (as validate counts them). */
function dayStats(list: Session[], cap: number | undefined): DayStats {
  const out = { gaps: 0, gapMinutes: 0, blocks: 0, excess: 0 }
  list.sort((a, b) => a.start - b.start || a.end - b.end)
  let end = -1
  let first = 0
  let count = 0
  const close = () => {
    if (cap !== undefined && count > 1 && end - first > cap) (out.blocks++, (out.excess += end - first - cap))
  }
  for (const s of list) {
    if (count && s.start <= end) {
      count++
      end = Math.max(end, s.end)
      continue
    }
    if (count) {
      const gap = s.start - end
      out.gapMinutes += gap
      if (gap > MAX_GAP) out.gaps++
      close()
    }
    ;[first, end, count] = [s.start, s.end, 1]
  }
  close()
  return out
}

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Move = [number, Session]
const same = (a: Session, b: Session) =>
  a.day === b.day && a.start === b.start && a.end === b.end && a.therapistId === b.therapistId && a.childIds.join() === b.childIds.join()

/**
 * The search state of one week, index for index, with what the cost needs kept up to date: each
 * therapist's and child's time slots (count and sum of index + 1, to tell who holds a slot), each team
 * therapist's and child's minutes per day, and each child's DayStats. `base` is the week before
 * Echilibrează: waiting and changes count against it.
 */
function searchState(base: Session[], ctx: Ctx, team: Therapist[]) {
  const data = ctx.data
  const caps = new Map(team.map((t) => [t.id, therapistTotals({ sessions: [] }, t).weekCap]))
  const dayCaps = new Map(team.map((t) => [t.id, therapistTotals({ sessions: [] }, t).dayCap]))
  const baseById = new Map(base.map((s) => [s.id, s]))
  const familiar = new Map<string, Set<string>>()
  for (const s of base) for (const c of s.childIds) familiar.set(c, new Set([...(familiar.get(c) ?? []), s.therapistId]))
  const cap = new Map(data.children.map((c) => [c.id, maxBlock(ctx, c.id)]))
  const target = new Map(data.children.map((c) => [c.id, c.weeklyMinutes ?? 0]))
  const dailyMax = new Map(data.children.map((c) => [c.id, c.dailyMaxMinutes ?? Infinity]))
  const of = (week: Session[], c: string, d: number) => week.filter((s) => s.day === d && s.childIds.includes(c))
  /** Each child's gap minutes per day in the base week. */
  const baseGap = new Map(data.children.map((c) => [c.id, DAYS.map((d) => dayStats(of(base, c.id, d), cap.get(c.id)).gapMinutes)]))

  /** Cost of how session `s` differs from where it was in the base week (a movable session keeps its child). */
  const change = (s: Session) => {
    const o = baseById.get(s.id)
    if (!o) return CHANGE
    if (s.day === o.day && s.start === o.start && s.end === o.end && s.therapistId === o.therapistId) return 0
    return CHANGE + (Math.abs(s.start - o.start) + Math.abs(s.end - s.start - (o.end - o.start))) / STEP +
      (s.therapistId !== o.therapistId ? THERAPIST + (familiar.get(s.childIds[0])?.has(s.therapistId) ? 0 : UNFAMILIAR) : 0) +
      (s.day !== o.day ? OTHER_DAY : 0)
  }

  // Keyed by therapist or child id (two maps, so ids never mix); no string building in the hot path.
  const grid = () => new Int32Array(2 * DAYS.length * SLOTS)
  let cur: Session[] = []
  let byChild = new Map<string, number[]>()
  let stats = new Map<string, DayStats[]>()
  let minutes = new Map<string, number[]>()
  let childDay = new Map<string, number[]>()
  const tOcc = new Map<string, Int32Array>()
  const cOcc = new Map<string, Int32Array>()
  let totals = { warn: 0, wait: 0, short: 0, change: 0 }
  const occOf = (m: Map<string, Int32Array>, id: string) => m.get(id) ?? m.set(id, grid()).get(id)!
  const statsOf = (c: string, d: number) => {
    const list: Session[] = []
    for (const j of byChild.get(c)!) if (cur[j].day === d) list.push(cur[j])
    return dayStats(list, cap.get(c))
  }
  const childMinutes = (c: string) => sum(childDay.get(c) ?? [])
  const shortOf = (c: string) => Math.max(0, target.get(c)! - childMinutes(c))
  const waitOf = (c: string, d: number, x: DayStats) => Math.max(0, x.gapMinutes - (baseGap.get(c)?.[d] ?? 0))

  const mark = (a: Int32Array, i: number, s: Session, sign: number) => {
    for (let t = s.start; t < s.end; t += STEP) {
      const k = (t - DAY_START) / STEP
      if (k < 0 || k >= SLOTS) continue
      a[2 * (s.day * SLOTS + k)] += sign
      a[2 * (s.day * SLOTS + k) + 1] += sign * (i + 1)
    }
  }
  /** Adds (sign 1) or removes (-1) session `s` as index `i` in the slots (with `slots`) and minutes (team therapists' with `teamMinutes`). */
  const occupy = (i: number, s: Session, sign: number, teamMinutes = true, slots = true) => {
    const dur = s.end - s.start
    if (slots) mark(occOf(tOcc, s.therapistId), i, s, sign)
    for (const c of s.childIds) {
      if (slots) mark(occOf(cOcc, c), i, s, sign)
      ;(childDay.get(c) ?? childDay.set(c, [0, 0, 0, 0, 0]).get(c)!)[s.day] += sign * dur
    }
    const m = teamMinutes && minutes.get(s.therapistId)
    if (m) m[s.day] += sign * dur
  }

  /** Starts over from `week` (index for index). */
  const load = (week: Session[]) => {
    cur = [...week]
    tOcc.clear()
    cOcc.clear()
    childDay = new Map()
    byChild = new Map(data.children.map((c) => [c.id, []]))
    cur.forEach((s, i) => {
      occupy(i, s, 1, false)
      for (const c of s.childIds) (byChild.get(c) ?? byChild.set(c, []).get(c)!).push(i)
    })
    minutes = new Map(team.map((t) => [t.id, therapistTotals({ sessions: cur }, t).days]))
    stats = new Map()
    totals = { warn: 0, wait: 0, short: 0, change: sum(cur.map(change)) }
    for (const c of byChild.keys()) {
      stats.set(c, DAYS.map((d) => statsOf(c, d)))
      for (const d of DAYS) {
        const x = stats.get(c)![d]
        totals.warn += x.gaps + x.blocks
        totals.wait += waitOf(c, d, x)
      }
      if (target.get(c) && shortOf(c) > 0) (totals.warn++, (totals.short += shortOf(c)))
    }
  }

  const total = (t = totals) => t.warn * WARNING + t.short * SHORT_MINUTE + t.wait * WAIT_MINUTE + imbalance(minutes, caps) + t.change

  /** Per child and per therapist, each day's slots where they may have a session (availability, absences, blocks). */
  const openT = new Map<string, Uint8Array>()
  const openC = new Map<string, Uint8Array>()
  const mask = (ok: (d: number, start: number, end: number) => boolean) => {
    const a = new Uint8Array(DAYS.length * SLOTS)
    for (const d of DAYS) for (let k = 0; k < SLOTS; k++) a[d * SLOTS + k] = +ok(d, DAY_START + k * STEP, DAY_START + (k + 1) * STEP)
    return a
  }
  const openOfT = (id: string) => openT.get(id) ?? openT.set(id, mask((d, start, end) =>
    !data.blocks.some((b) => b.therapistId === id && b.day === d && b.start < end && start < b.end))).get(id)!
  const openOfC = (id: string) => openC.get(id) ?? openC.set(id, mask((d, start, end) =>
    !data.childAbsences?.some((x) => x.childId === id && x.day === d) &&
    !!ctx.children.get(id)?.availability.some((w) => w.day === d && w.start <= start && end <= w.end))).get(id)!
  /** Whether the child and therapist of `to` may be there (not whether the slot is free). Compatibility is the caller's. */
  const allowed = (to: Session) => {
    if (to.start < DAY_START || to.end > DAY_END) return false
    const [ts, cs] = [openOfT(to.therapistId), openOfC(to.childIds[0])]
    for (let k = to.day * SLOTS + (to.start - DAY_START) / STEP, n = to.day * SLOTS + (to.end - DAY_START) / STEP; k < n; k++) if (!ts[k] || !cs[k]) return false
    return true
  }

  /** Whether `to` fits the slots (with `slots`) and minutes, its own session taken out already. */
  const fits = (to: Session, slots: boolean) => {
    const c = to.childIds[0]
    const t = to.therapistId
    const dur = to.end - to.start
    if (!allowed(to)) return false
    if (slots) {
      const [ts, cs] = [occOf(tOcc, t), occOf(cOcc, c)]
      for (let k = (to.start - DAY_START) / STEP; k < (to.end - DAY_START) / STEP; k++)
        if (ts[2 * (to.day * SLOTS + k)] || cs[2 * (to.day * SLOTS + k)]) return false
    }
    const m = minutes.get(t)
    if (!m || m[to.day] + dur > dayCaps.get(t)! || sum(m) + dur > caps.get(t)!) return false
    return (childDay.get(c)?.[to.day] ?? 0) + dur <= dailyMax.get(c)!
  }

  /**
   * The cost with `moves` made (null when one does not fit, with `check`, or would make a block over Max.
   * bloc longer or add one). With `keep` the moves stay made. `free`: the slots are known free (see
   * holder), so they need no update or check (only for a trial, never with `keep`).
   */
  const apply = (moves: Move[], check: boolean, keep: boolean, free = false): number | null => {
    const slots = !free
    const olds = moves.map(([i]) => cur[i])
    for (const [i] of moves) occupy(i, cur[i], -1, true, slots)
    let k = 0
    for (; k < moves.length; k++) {
      const [i, to] = moves[k]
      if (check && !fits(to, slots)) break
      occupy(i, to, 1, true, slots)
      cur[i] = to
    }
    let result: number | null = null
    if (k === moves.length) {
      const next = { ...totals }
      const fresh: [string, number, DayStats][] = []
      let ok = true
      moves.forEach(([, to], m) => {
        const c = to.childIds[0]
        for (const d of to.day === olds[m].day ? [to.day] : [olds[m].day, to.day]) {
          if (fresh.some((f) => f[0] === c && f[1] === d)) continue
          const [x, was] = [statsOf(c, d), stats.get(c)![d]]
          fresh.push([c, d, x])
          if (x.blocks > was.blocks || x.excess > was.excess) ok = false
          next.warn += x.gaps + x.blocks - was.gaps - was.blocks
          next.wait += waitOf(c, d, x) - waitOf(c, d, was)
        }
        next.change += change(to) - change(olds[m])
      })
      // Each moved child's hours: what they lack now, against before (the moves' minutes taken back).
      for (const c of new Set(moves.map(([, to]) => to.childIds[0]))) {
        if (!target.get(c)) continue
        const now = shortOf(c)
        const added = sum(moves.map(([, to], m) => (to.childIds[0] === c ? to.end - to.start - (olds[m].end - olds[m].start) : 0)))
        const was = Math.max(0, target.get(c)! - (childMinutes(c) - added))
        next.warn += (now > 0 ? 1 : 0) - (was > 0 ? 1 : 0)
        next.short += now - was
      }
      if (ok) result = total(next)
      if (ok && keep) {
        totals = next
        for (const [c, d, x] of fresh) stats.get(c)![d] = x
        return result
      }
    }
    for (let j = k - 1; j >= 0; j--) occupy(moves[j][0], moves[j][1], -1, true, slots)
    moves.forEach(([i], j) => {
      cur[i] = olds[j]
      occupy(i, olds[j], 1, true, slots)
    })
    return result
  }

  /**
   * Who holds the slots `to` needs, besides session `i` itself: -1 nobody, the index of the one session
   * that does, or -2 for more than one.
   */
  const holder = (i: number, to: Session): number => {
    const own = cur[i]
    let who = -1
    for (const [a, mine] of [[occOf(tOcc, to.therapistId), own.therapistId === to.therapistId], [occOf(cOcc, to.childIds[0]), true]] as const) {
      for (let t = to.start; t < to.end; t += STEP) {
        const k = 2 * (to.day * SLOTS + (t - DAY_START) / STEP)
        const here = mine && own.day === to.day && own.start <= t && t < own.end ? 1 : 0
        const count = a[k] - here
        if (!count) continue
        if (count > 1) return -2
        const j = a[k + 1] - here * (i + 1) - 1
        if (who >= 0 && who !== j) return -2
        who = j
      }
    }
    return who
  }

  return { load, total, apply, holder, allowed, week: () => cur, shortOf, target }
}

/**
 * Echilibrează (M14, M15): first what Optimizează does (generate with optimize, keeping therapists), then it
 * removes every warning a move can remove, then evens out the therapists' load. The cost, in order:
 * warnings (waits over 30 minutes, blocks over Max. bloc, children under their weekly hours), then the
 * minutes children lack of their weekly hours and wait beyond the base week, then the imbalance (each
 * therapist's share of their weekly cap off the team's mean, and their day spread), then the number and
 * size of the changes (a therapist change costs more, an unfamiliar one more still).
 * Moves, with no gentle limits: any non-pinned, non-group session may go to any time on any day its child
 * already comes, with any compatible therapist of the team; one other session may move to make room
 * (that one anywhere too); a session of a child under their weekly hours may grow by 30 minutes. The
 * search makes the best move while one lowers the cost, then, from a fixed seed, kicks a few sessions to
 * random valid slots and searches again, keeping the best week found (iterated local search). Every
 * hard rule holds (confirmed by hardCodes for every move made); no block over Max. bloc is made or
 * made longer; pinned sessions and groups stay; only therapists who work in the week take sessions.
 * Last, each child's change set must lower the cost alone (keepImproving), so per-child approval
 * never invites the next run to undo it. Deterministic. `base.unplaced` stays uncovered.
 */
export function balanceWeek(base: Week, data: PlannerData): Proposal {
  const ctx = context(data, base.sessions)
  const p0 = generate(base, data, { optimize: true })
  const start = placedSessions(p0)
  const team = data.therapists.filter((t) => start.some((s) => s.therapistId === t.id))
  if (!team.length) return p0
  const st = searchState(base.sessions, ctx, team)
  st.load(start)
  const movable = start.flatMap((s, i) =>
    !s.pinned && s.childIds.length === 1 && team.some((t) => t.id === s.therapistId) && !inGroup(s, start) ? [i] : [])
  const canMove = new Set(movable)
  // A child never gets a new day to come in.
  const days = new Map(data.children.map((c) => [c.id, DAYS.filter((d) => start.some((s) => s.day === d && s.childIds.includes(c.id)))]))
  const who = new Map(data.children.map((c) => [c.id, team.filter((t) => isCompatible({ therapistId: t.id, childIds: [c.id] }, ctx))]))

  /** Every slot session `i` could go to: any team therapist compatible with its child, any day the child comes, any time. */
  function* slots(i: number): Generator<Session> {
    const s = st.week()[i]
    const c = s.childIds[0]
    const dur = s.end - s.start
    for (const t of who.get(c) ?? [])
      for (const day of days.get(c) ?? [])
        for (let start = DAY_START; start + dur <= DAY_END; start += STEP)
          if (t.id !== s.therapistId || day !== s.day || start !== s.start) yield { ...s, therapistId: t.id, day, start, end: start + dur }
    // A child under their weekly hours: the session may grow by 30 minutes, never past their Max. bloc.
    if (st.target.get(c) && st.shortOf(c) > 0 && dur + STEP <= Math.max(dur, maxBlock(ctx, c) ?? Infinity)) {
      yield { ...s, start: s.start - STEP }
      yield { ...s, end: s.end + STEP }
    }
  }
  /** Whether the moves keep every hard rule (the slots check is fast; this one is validate's). */
  const confirm = (moves: Move[]) => {
    const next = [...st.week()]
    for (const [i, to] of moves) next[i] = to
    return moves.every(([i, to]) => !hardCodes(to, next.filter((_, j) => j !== i), ctx, false).some((c) => c !== 'childLongBlock'))
  }
  const refused = new Set<string>()
  const keyOf = (moves: Move[]) => moves.map(([i, s]) => `${i}|${s.therapistId}|${s.day}|${s.start}|${s.end}`).join('#')

  /** Makes the best move (one session, or two where one makes room) while one lowers the cost. */
  const descend = () => {
    for (;;) {
      const now = st.total()
      let best: { moves: Move[]; cost: number } | undefined
      const consider = (moves: Move[], free = false) => {
        const cost = st.apply(moves, true, false, free)
        if (cost !== null && cost < (best?.cost ?? now) - EPS && !refused.has(keyOf(moves))) best = { moves, cost }
      }
      const room: { i: number; to: Session; j: number; cost: number }[] = []
      for (const i of movable)
        for (const to of slots(i)) {
          if (!st.allowed(to)) continue
          const j = st.holder(i, to)
          if (j === -1) consider([[i, to]], true)
          else if (j >= 0 && canMove.has(j)) {
            // Worth making room only where the move alone (the other session left aside) would pay.
            const cost = st.apply([[i, to]], false, false)
            if (cost !== null && cost < now - EPS) room.push({ i, to, j, cost })
          }
        }
      room.sort((a, b) => a.cost - b.cost)
      for (const { i, to, j } of room.slice(0, ROOM_TRIES)) for (const toJ of slots(j)) if (st.allowed(toJ)) consider([[i, to], [j, toJ]])
      if (!best) return
      if (confirm(best.moves)) st.apply(best.moves, true, true)
      else refused.add(keyOf(best.moves))
    }
  }
  const kick = (rnd: () => number) => {
    for (let n = 0; n < KICK; n++) {
      const i = movable[Math.floor(rnd() * movable.length)]
      const options = [...slots(i)].filter((to) => st.allowed(to) && st.apply([[i, to]], true, false) !== null)
      if (!options.length) continue
      const to = options[Math.floor(rnd() * options.length)]
      if (confirm([[i, to]])) st.apply([[i, to]], true, true)
    }
  }

  const rnd = random(SEED)
  descend()
  let best = [...st.week()]
  let bestCost = st.total()

  for (let r = 0, idle = 0; r < ROUNDS && idle < IDLE && movable.length; r++, idle++) {
    kick(rnd)
    descend()
    if (st.total() < bestCost - EPS) [best, bestCost, idle] = [[...st.week()], st.total(), -1]
    else st.load(best)
  }

  const proposal = proposalOf(p0, start, best, ctx)
  return keepImproving(base.sessions, proposal, data, (w) => {
    st.load(w)
    return st.total()
  })
}

/**
 * The proposal: Optimizează's items (`p0`, whose sessions are `start`), each with its session's place in
 * `week`. A session back at its base slot is kept. Reasons added for what the search changed:
 * `balance` (another therapist), `shortenGap` / `childLongBlock` (its child has fewer waits over 30
 * minutes / blocks over Max. bloc on those days), `childHours` (longer); for another time or day that
 * did nothing for its own child, `makeRoom` (another moved session took its old slot, or it moved within
 * the day with its therapist) or `balanceDay` (another day).
 */
function proposalOf(p0: Proposal, start: Session[], week: Session[], ctx: Ctx): Proposal {
  const index = new Map(start.map((s, i) => [s.id, i]))
  const stat = (list: Session[], c: string, d: number) => dayStats(list.filter((s) => s.day === d && s.childIds.includes(c)), maxBlock(ctx, c))
  const fewer = (c: string, ds: number[], k: 'gaps' | 'blocks') =>
    sum(ds.map((d) => stat(week, c, d)[k])) < sum(ds.map((d) => stat(start, c, d)[k]))
  const why = (i: number): ReasonCode[] => {
    const [s, o] = [week[i], start[i]]
    const c = s.childIds[0]
    const ds = [...new Set([s.day, o.day])]
    const out: ReasonCode[] = []
    if (s.therapistId !== o.therapistId) out.push('balance')
    if (s.end - s.start !== o.end - o.start) out.push('childHours')
    if (fewer(c, ds, 'gaps')) out.push('shortenGap')
    if (fewer(c, ds, 'blocks')) out.push('childLongBlock')
    // Another time or day that did nothing for its own child: it made room, or evens out a therapist's days.
    if ((s.day !== o.day || s.start !== o.start) && !out.some((r) => r !== 'balance')) {
      const taken = week.some((x, j) => j !== i && x !== start[j] && x.day === o.day && overlaps(x, o) && x.therapistId === o.therapistId)
      if (taken || (s.day === o.day && s.therapistId === o.therapistId)) out.push('makeRoom')
      else if (s.day !== o.day) out.push('balanceDay')
    }
    return out
  }
  return p0.map((item): ProposalItem => {
    if (item.status === 'uncovered') return item
    const i = index.get(item.session.id)!
    const s = week[i]
    if (s === start[i]) return item
    const from = item.from ?? item.session
    if (same(s, from)) return { session: from, status: 'kept', reasons: [] }
    return { session: s, status: 'moved', from, reasons: [...new Set([...(item.status === 'moved' ? item.reasons : []), ...why(i)])] }
  })
}
