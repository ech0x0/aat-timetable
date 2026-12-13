import { DAY_END, DAY_START, DAYS, STEP } from '../model/constants'
import type { Day, PlannerData, Session } from '../model'
import { context, hardCodes, overlaps } from './validate'

/** Which gentle Optimizează limit a gap fix breaks (M12). */
export type GapBend = 'bigShift' | 'otherHalf' | 'otherDay'

/** The smallest change that removes one child's wait over 30 minutes on one day, beyond Optimizează's limits. */
export interface GapFix {
  childId: string
  day: Day
  /** The wait it removes, in minutes. */
  wait: number
  /** Each moved session, from and to (same id); one or two of them. */
  moves: { from: Session; to: Session }[]
  bends: GapBend[]
}

const MAX_GAP = 30
/** The furthest Optimizează moves a session; a fix moving one further bends `bigShift`. */
const GENTLE_SHIFT = 60
const BENDS: GapBend[] = ['bigShift', 'otherHalf', 'otherDay']
const half = (s: Session) => (s.start < 13 * 60 ? 0 : 1)
const cmp = (a: number[], b: number[]) => a.reduce((r, x, i) => r || x - b[i], 0)

/** The child's waits over MAX_GAP that day, in minutes (as validate counts them). */
function longWaits(childId: string, day: number, sessions: Session[]): number[] {
  const list = sessions.filter((s) => s.day === day && s.childIds.includes(childId)).sort((a, b) => a.start - b.start || a.end - b.end)
  const out: number[] = []
  let end = list[0]?.end ?? 0
  for (const s of list.slice(1)) {
    if (s.start - end > MAX_GAP) out.push(s.start - end)
    end = Math.max(end, s.end)
  }
  return out
}

/** Which of Optimizează's limits moving `from` to `to` breaks. */
const bendsOf = (from: Session, to: Session): GapBend[] =>
  to.day !== from.day ? ['otherDay'] : [
    ...(Math.abs(to.start - from.start) > GENTLE_SHIFT ? ['bigShift' as const] : []),
    ...(half(to) !== half(from) ? ['otherHalf' as const] : []),
  ]

/**
 * For every child and day with a wait over 30 minutes left in `week`, the smallest fix that removes all of
 * that day's waits over 30 minutes by moving one or two of the child's sessions that day, each with its own
 * therapist, to that day or another day the child already comes. It keeps every hard rule and the child's
 * Max. bloc (by default the child's longest block in `week`), and gives the child no new wait over 30
 * minutes on another day, but may break Optimizează's limits (`bends`). Smallest: fewest bends, then fewest
 * minutes moved (a day counts 1440), then fewest moves, then the earliest slots. Pinned sessions and groups
 * stay. Days with no such fix are left out. Deterministic.
 * shortcut: a moved session keeps its therapist; offer another therapist if coordinators ask for it.
 */
export function gapFixes(week: Session[], data: PlannerData): GapFix[] {
  const ctx = context(data, week)
  const out: GapFix[] = []
  for (const child of data.children)
    for (const day of DAYS) {
      const c = child.id
      const waits = longWaits(c, day, week)
      if (!waits.length) continue
      const own = week.filter((s) => s.day === day && s.childIds.includes(c) && !s.pinned && s.childIds.length === 1 && ctx.therapists.has(s.therapistId) &&
        !week.some((o) => o !== s && o.therapistId === s.therapistId && o.day === s.day && overlaps(o, s)))
      const days = [day, ...DAYS.filter((d) => d !== day && week.some((s) => s.day === d && s.childIds.includes(c)))]
      let best: { moves: GapFix['moves']; bends: GapBend[]; key: number[] } | undefined
      for (const set of own.flatMap((a, k) => [[a], ...own.slice(k + 1).map((b) => [a, b])])) {
        const rest = week.filter((s) => !set.includes(s))
        // Each session's slots that fit next to the sessions that stay; the pair is checked whole below.
        const slots = set.map((s) => days.flatMap((d) => {
          const list: Session[] = []
          for (let start = DAY_START; start + s.end - s.start <= DAY_END; start += STEP) {
            const to = { ...s, day: d, start, end: start + s.end - s.start }
            if ((d !== s.day || start !== s.start) && !hardCodes(to, rest, ctx, false).length) list.push(to)
          }
          return list
        }))
        for (const tos of slots.reduce<Session[][]>((acc, l) => acc.flatMap((a) => l.map((x) => [...a, x])), [[]])) {
          const next = [...rest, ...tos]
          if (longWaits(c, day, next).length) continue
          if (days.some((d) => longWaits(c, d, next).length > longWaits(c, d, week).length)) continue
          if (tos.length > 1 && tos.some((t) => hardCodes(t, next.filter((o) => o !== t), ctx, false).length)) continue
          const moves = set.map((from, k) => ({ from, to: tos[k] }))
          const bends = BENDS.filter((b) => moves.some((m) => bendsOf(m.from, m.to).includes(b)))
          const minutes = moves.reduce((a, m) => a + Math.abs(m.to.day - m.from.day) * 1440 + Math.abs(m.to.start - m.from.start), 0)
          const key = [bends.length, minutes, moves.length, ...tos.flatMap((t) => [t.day, t.start])]
          if (!best || cmp(key, best.key) < 0) best = { moves, bends, key }
        }
      }
      if (best) out.push({ childId: c, day, wait: waits.reduce((a, w) => a + w, 0), moves: best.moves, bends: best.bends })
    }
  return out
}
