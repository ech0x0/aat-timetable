import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm, placedSessions } from '../model'
import type { Day, PlannerData, Proposal, Session, Week } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { explainUncovered } from './explain'
import { generate } from './generate'
import { childBlocks, isHard, validate } from './validate'

/**
 * Output quality of the generator on fixed scenarios, against a recorded baseline: no scenario may get
 * worse on any metric. Set QUALITY_LOG to a file path to write the table there.
 */

const absent = (data: PlannerData, therapistId: string, days: Day[]): PlannerData => ({
  ...data,
  blocks: [...data.blocks, ...days.map((day) => ({ therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' as const }))],
})
const onlyFrom = (data: PlannerData, childId: string, from: number): PlannerData => ({
  ...data,
  children: data.children.map((c) => (c.id === childId ? { ...c, availability: DAYS.map((day) => ({ day, start: from, end: DAY_END })) } : c)),
})
const childAway = (data: PlannerData, childId: string, days: Day[]): PlannerData => ({
  ...data,
  childAbsences: [...(data.childAbsences ?? []), ...days.map((day) => ({ childId, day }))],
})
const dailyMax = (data: PlannerData, childId: string, minutes: number): PlannerData => ({
  ...data,
  children: data.children.map((c) => (c.id === childId ? { ...c, dailyMaxMinutes: minutes } : c)),
})

const scenarios: { name: string; base: Week; data: PlannerData }[] = [
  ...[['demo', demoWeek, demoData], ['large', demoLargeWeek, demoLargeData]].flatMap(([set, base, data]) =>
    (data as PlannerData).therapists.flatMap((t) =>
      DAYS.map((d) => ({ name: `${set} ${t.id} absent d${d}`, base: base as Week, data: absent(data as PlannerData, t.id, [d]) })),
    ),
  ),
  { name: 'demo l+s absent d0-3', base: demoWeek, data: absent(absent(demoData, 'l', [0, 1, 2, 3]), 's', [0, 1, 2, 3]) },
  { name: 'demo as after 14:00', base: demoWeek, data: onlyFrom(demoData, 'as', hm(14)) },
  // M9: child absences (A.D. and C.L. in group sessions in the large week) and a child's daily maximum
  // (D.B. has 2 h on Monday and Wednesday, A.S. 3 sessions on Tuesday and none on Wednesday).
  { name: 'demo as child absent d1', base: demoWeek, data: childAway(demoData, 'as', [1]) },
  { name: 'demo db max 1h', base: demoWeek, data: dailyMax(demoData, 'db', 60) },
  { name: 'demo db max 1h, as absent d1', base: demoWeek, data: childAway(dailyMax(demoData, 'db', 60), 'as', [1]) },
  { name: 'large ad child absent d1', base: demoLargeWeek, data: childAway(demoLargeData, 'ad', [1]) },
  { name: 'large cl child absent d3', base: demoLargeWeek, data: childAway(demoLargeData, 'cl', [3]) },
]

const METRICS = ['uncovered', 'moved', 'children', 'waits', 'caps', 'hard', 'time', 'days', 'therapist', 'shift', 'block'] as const
type Metrics = Record<(typeof METRICS)[number], number>

/** Each child's sessions as comparable strings, to see whose week changed. */
const childSlots = (sessions: Session[]) => {
  const out = new Map<string, string[]>()
  for (const s of sessions)
    for (const c of s.childIds) out.set(c, [...(out.get(c) ?? []), `${s.day}|${s.start}|${s.end}|${s.therapistId}`])
  return new Map([...out].map(([c, l]) => [c, l.sort().join()]))
}

function measure(base: Week, p: Proposal, data: PlannerData): Metrics {
  const week = placedSessions(p)
  const v = validate({ sessions: week }, data)
  const before = childSlots(base.sessions)
  const after = childSlots(week)
  const inside = (f: Session, s: Session) => f.therapistId === s.therapistId && f.day === s.day && f.start >= s.start && f.end <= s.end
  // A split group gives one moved item per child: it is one session moved.
  const moved = [...new Map(p.filter((i) => i.status === 'moved' && !inside(i.from!, i.session)).map((i) => [i.from!, i])).values()]
  return {
    uncovered: p.filter((i) => i.status === 'uncovered').length,
    moved: moved.length,
    children: new Set([...before.keys(), ...after.keys()]).size - [...before].filter(([c, l]) => after.get(c) === l).length,
    waits: v.filter((x) => x.code === 'childGap').length,
    caps: v.filter((x) => x.code === 'dailyCap' || x.code === 'weeklyCap').length,
    hard: v.filter((x) => isHard(x.code)).length,
    time: moved.filter((i) => i.session.day === i.from!.day && i.session.start !== i.from!.start).length,
    days: moved.filter((i) => i.session.day !== i.from!.day).length,
    therapist: moved.filter((i) => i.session.therapistId !== i.from!.therapistId).length,
    // The largest same-day shift of a moved session, in minutes; a merged part sits at either end of its session.
    shift: Math.max(0, ...moved.filter((i) => i.session.day === i.from!.day).map((i) =>
      Math.min(Math.abs(i.session.start - i.from!.start), i.reasons.includes('merged') ? Math.abs(i.session.end - i.from!.end) : Infinity))),
    // A child's longest block of back-to-back sessions (two or more), in minutes.
    block: Math.max(0, ...data.children.flatMap((c) => DAYS.flatMap((d) => childBlocks(week, c.id, d)))
      .filter((b) => b.length > 1).map((b) => Math.max(...b.map((s) => s.end)) - b[0].start)),
  }
}

// In METRICS order: Generează, then Optimizează with keepTherapist: false. Re-recorded with M11 (gentle
// Optimizează; Max. bloc, by default each child's longest block in the base week). Against the earlier
// baseline, uncovered rose only where that result made a block longer than the child already has (e.g.
// A.D. 8-9 next to 9-12 on Wednesday, 4 h against 3 h) or, keeping the therapist, relied on moves
// Optimizează no longer makes (e.g. M.N. moved 5 h 30 on Wednesday to make room).
// Optimizează re-recorded with M12 (make-room moves): fewer waits over 30 minutes for a few more moved
// sessions; uncovered, caps, hard and block unchanged. Shift measures a merged part from the nearer end.
const BASELINE: Record<string, [number[], number[]]> = {
  'demo aa absent d0': [[0, 3, 3, 4, 0, 0, 1, 1, 2, 60, 180], [0, 14, 7, 1, 0, 0, 7, 1, 10, 180, 180]],
  'demo aa absent d1': [[0, 2, 2, 5, 0, 0, 0, 1, 2, 0, 180], [0, 12, 6, 2, 0, 0, 6, 1, 9, 60, 180]],
  'demo aa absent d2': [[0, 3, 3, 5, 0, 0, 1, 1, 2, 180, 180], [0, 14, 8, 1, 0, 0, 9, 1, 8, 180, 180]],
  'demo aa absent d3': [[0, 2, 2, 4, 0, 0, 1, 1, 1, 90, 180], [0, 15, 6, 0, 0, 0, 8, 1, 9, 90, 180]],
  'demo aa absent d4': [[0, 2, 2, 5, 0, 0, 0, 0, 2, 0, 180], [0, 15, 6, 1, 0, 0, 9, 0, 9, 60, 180]],
  'demo l absent d0': [[0, 3, 3, 5, 0, 0, 1, 0, 3, 60, 180], [0, 15, 9, 1, 0, 0, 7, 0, 10, 60, 180]],
  'demo l absent d1': [[0, 1, 1, 5, 0, 0, 0, 0, 1, 0, 180], [0, 10, 6, 1, 0, 0, 7, 0, 4, 60, 180]],
  'demo l absent d2': [[0, 3, 3, 5, 0, 0, 1, 1, 3, 120, 180], [0, 15, 8, 1, 0, 0, 7, 1, 10, 60, 180]],
  'demo l absent d3': [[0, 1, 1, 5, 0, 0, 1, 0, 1, 30, 180], [0, 12, 6, 1, 0, 0, 8, 0, 6, 60, 180]],
  'demo l absent d4': [[0, 2, 2, 5, 0, 0, 0, 0, 2, 0, 180], [0, 14, 7, 1, 0, 0, 8, 0, 8, 60, 180]],
  'demo s absent d0': [[1, 2, 3, 4, 0, 0, 1, 1, 2, 60, 180], [0, 15, 7, 1, 0, 0, 9, 2, 8, 60, 180]],
  'demo s absent d1': [[0, 5, 5, 5, 0, 0, 1, 1, 4, 180, 180], [0, 13, 7, 1, 0, 0, 8, 1, 6, 120, 180]],
  'demo s absent d2': [[0, 5, 4, 4, 0, 0, 1, 3, 3, 180, 180], [0, 14, 8, 1, 0, 0, 7, 3, 9, 180, 180]],
  'demo s absent d3': [[1, 2, 3, 4, 0, 0, 2, 0, 2, 270, 180], [0, 15, 7, 0, 0, 0, 9, 1, 9, 270, 180]],
  'demo s absent d4': [[1, 2, 2, 5, 0, 0, 0, 0, 2, 0, 180], [0, 13, 6, 1, 0, 0, 8, 1, 6, 60, 180]],
  'large bi absent d0': [[3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large bi absent d1': [[2, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210], [2, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210]],
  'large bi absent d2': [[1, 2, 3, 0, 0, 0, 0, 2, 1, 0, 210], [1, 2, 3, 0, 0, 0, 0, 2, 1, 0, 210]],
  'large bi absent d3': [[3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large bi absent d4': [[3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large cp absent d0': [[1, 3, 4, 0, 0, 0, 1, 2, 3, 30, 210], [1, 3, 4, 0, 0, 0, 1, 2, 3, 30, 210]],
  'large cp absent d1': [[0, 4, 3, 0, 0, 0, 2, 2, 4, 120, 210], [0, 4, 3, 0, 0, 0, 2, 2, 4, 120, 210]],
  'large cp absent d2': [[2, 3, 5, 0, 0, 0, 1, 2, 3, 30, 210], [2, 3, 5, 0, 0, 0, 1, 2, 3, 30, 210]],
  'large cp absent d3': [[2, 1, 2, 0, 0, 0, 0, 1, 1, 0, 210], [2, 1, 2, 0, 0, 0, 0, 1, 1, 0, 210]],
  'large cp absent d4': [[1, 4, 4, 0, 0, 0, 2, 1, 4, 180, 210], [1, 4, 4, 0, 0, 0, 2, 1, 4, 60, 210]],
  'large dm absent d0': [[3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210], [3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210]],
  'large dm absent d1': [[3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210], [3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210]],
  'large dm absent d2': [[2, 1, 3, 1, 0, 0, 0, 1, 1, 0, 210], [2, 3, 3, 0, 0, 0, 2, 1, 1, 60, 210]],
  'large dm absent d3': [[3, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210], [3, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210]],
  'large dm absent d4': [[2, 1, 3, 0, 0, 0, 0, 0, 1, 0, 210], [2, 1, 3, 0, 0, 0, 0, 0, 1, 0, 210]],
  'large er absent d0': [[2, 2, 4, 0, 0, 0, 1, 1, 1, 360, 210], [2, 2, 4, 0, 0, 0, 1, 1, 1, 360, 210]],
  'large er absent d1': [[3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large er absent d2': [[2, 1, 2, 0, 0, 0, 0, 1, 0, 0, 210], [2, 1, 2, 0, 0, 0, 0, 1, 0, 0, 210]],
  'large er absent d3': [[3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large er absent d4': [[3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210], [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large ft absent d0': [[2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210], [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large ft absent d1': [[0, 2, 2, 0, 0, 0, 2, 0, 2, 150, 210], [0, 2, 2, 0, 0, 0, 2, 0, 2, 150, 210]],
  'large ft absent d2': [[2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210], [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210]],
  'large ft absent d3': [[1, 2, 4, 0, 0, 0, 0, 2, 0, 0, 210], [1, 2, 4, 0, 0, 0, 0, 2, 0, 0, 210]],
  'large ft absent d4': [[0, 2, 2, 0, 0, 0, 1, 1, 1, 30, 210], [0, 2, 2, 0, 0, 0, 1, 1, 1, 30, 210]],
  'large gv absent d0': [[4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210], [4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210]],
  'large gv absent d1': [[4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210], [4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210]],
  'large gv absent d2': [[3, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210], [3, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210]],
  'large gv absent d3': [[2, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210], [2, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210]],
  'large gv absent d4': [[2, 0, 2, 1, 0, 0, 0, 0, 0, 0, 210], [2, 0, 2, 1, 0, 0, 0, 0, 0, 0, 210]],
  'demo l+s absent d0-3': [[8, 16, 10, 2, 0, 0, 2, 7, 13, 240, 180], [8, 16, 10, 0, 0, 0, 4, 10, 13, 60, 180]],
  'demo as after 14:00': [[0, 1, 1, 5, 0, 0, 1, 0, 1, 150, 180], [0, 13, 7, 1, 0, 0, 8, 0, 7, 150, 180]],
  'demo as child absent d1': [[0, 3, 1, 5, 0, 0, 0, 3, 0, 0, 180], [0, 13, 7, 1, 0, 0, 7, 3, 5, 60, 180]],
  'demo db max 1h': [[1, 1, 1, 4, 0, 0, 0, 1, 0, 0, 180], [1, 10, 4, 1, 0, 0, 4, 1, 6, 60, 180]],
  'demo db max 1h, as absent d1': [[1, 4, 2, 4, 0, 0, 0, 4, 0, 0, 180], [1, 12, 6, 1, 0, 0, 4, 4, 6, 60, 180]],
  'large ad child absent d1': [[1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 210], [1, 2, 2, 0, 0, 0, 1, 1, 2, 0, 210]],
  'large cl child absent d3': [[0, 2, 1, 0, 0, 0, 0, 2, 0, 0, 210], [0, 2, 1, 0, 0, 0, 0, 2, 0, 0, 210]],
}

// Optimizează with keepTherapist (the default), in METRICS order. Re-recorded with M11, then M12.
const KEEP: Record<string, number[]> = {
  'demo aa absent d0': [0, 7, 6, 1, 0, 0, 6, 1, 2, 180, 180],
  'demo aa absent d1': [0, 5, 5, 2, 0, 0, 4, 1, 2, 60, 180],
  'demo aa absent d2': [0, 8, 7, 1, 0, 0, 7, 1, 2, 180, 180],
  'demo aa absent d3': [0, 8, 6, 0, 0, 0, 7, 1, 1, 90, 180],
  'demo aa absent d4': [0, 8, 6, 1, 0, 0, 7, 0, 2, 60, 180],
  'demo l absent d0': [0, 8, 7, 1, 0, 0, 7, 0, 3, 60, 180],
  'demo l absent d1': [0, 7, 6, 1, 0, 0, 6, 0, 1, 60, 180],
  'demo l absent d2': [0, 8, 6, 1, 0, 0, 7, 1, 3, 60, 180],
  'demo l absent d3': [0, 7, 5, 1, 0, 0, 7, 0, 1, 60, 180],
  'demo l absent d4': [0, 8, 6, 1, 0, 0, 6, 0, 2, 60, 180],
  'demo s absent d0': [0, 9, 6, 1, 0, 0, 7, 2, 2, 60, 180],
  'demo s absent d1': [0, 11, 7, 1, 0, 0, 7, 1, 4, 120, 180],
  'demo s absent d2': [0, 8, 7, 1, 0, 0, 5, 3, 3, 180, 180],
  'demo s absent d3': [1, 5, 5, 1, 0, 0, 5, 0, 2, 270, 180],
  'demo s absent d4': [1, 8, 5, 1, 0, 0, 6, 0, 2, 60, 180],
  'large bi absent d0': [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210],
  'large bi absent d1': [2, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210],
  'large bi absent d2': [1, 2, 3, 0, 0, 0, 0, 2, 1, 0, 210],
  'large bi absent d3': [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210],
  'large bi absent d4': [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210],
  'large cp absent d0': [1, 3, 4, 0, 0, 0, 1, 2, 3, 30, 210],
  'large cp absent d1': [0, 4, 3, 0, 0, 0, 2, 2, 4, 120, 210],
  'large cp absent d2': [2, 3, 5, 0, 0, 0, 1, 2, 3, 30, 210],
  'large cp absent d3': [2, 1, 2, 0, 0, 0, 0, 1, 1, 0, 210],
  'large cp absent d4': [1, 4, 4, 0, 0, 0, 2, 1, 4, 60, 210],
  'large dm absent d0': [3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210],
  'large dm absent d1': [3, 1, 4, 1, 0, 0, 0, 1, 1, 0, 210],
  'large dm absent d2': [2, 3, 3, 0, 0, 0, 2, 1, 1, 60, 210],
  'large dm absent d3': [3, 1, 4, 0, 0, 0, 0, 1, 1, 0, 210],
  'large dm absent d4': [2, 1, 3, 0, 0, 0, 0, 0, 1, 0, 210],
  'large er absent d0': [2, 2, 4, 0, 0, 0, 1, 1, 1, 360, 210],
  'large er absent d1': [3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210],
  'large er absent d2': [2, 1, 2, 0, 0, 0, 0, 1, 0, 0, 210],
  'large er absent d3': [3, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210],
  'large er absent d4': [3, 0, 3, 0, 0, 0, 0, 0, 0, 0, 210],
  'large ft absent d0': [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210],
  'large ft absent d1': [0, 2, 2, 0, 0, 0, 2, 0, 2, 150, 210],
  'large ft absent d2': [2, 0, 2, 0, 0, 0, 0, 0, 0, 0, 210],
  'large ft absent d3': [1, 2, 4, 0, 0, 0, 0, 2, 0, 0, 210],
  'large ft absent d4': [0, 2, 2, 0, 0, 0, 1, 1, 1, 30, 210],
  'large gv absent d0': [4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210],
  'large gv absent d1': [4, 1, 4, 0, 0, 0, 0, 1, 0, 0, 210],
  'large gv absent d2': [3, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210],
  'large gv absent d3': [2, 2, 4, 0, 0, 0, 0, 2, 1, 0, 210],
  'large gv absent d4': [2, 0, 2, 1, 0, 0, 0, 0, 0, 0, 210],
  'demo l+s absent d0-3': [8, 16, 10, 0, 0, 0, 4, 10, 13, 60, 180],
  'demo as after 14:00': [0, 7, 6, 1, 0, 0, 7, 0, 1, 150, 180],
  'demo as child absent d1': [0, 9, 6, 1, 0, 0, 6, 3, 0, 60, 180],
  'demo db max 1h': [1, 6, 5, 1, 0, 0, 5, 1, 0, 60, 180],
  'demo db max 1h, as absent d1': [1, 9, 6, 1, 0, 0, 5, 4, 0, 60, 180],
  'large ad child absent d1': [1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 210],
  'large cl child absent d3': [0, 2, 1, 0, 0, 0, 0, 2, 0, 0, 210],
}

/** Reasons for moving a session that broke no rule. */
const COMFORT = ['shortenGap', 'makeRoom', 'balance', 'merged']

const MODES = [
  ['gen', {}],
  ['opt', { optimize: true, keepTherapist: false }],
  ['keep', { optimize: true }],
] as const

/** The largest value `got` may have: the baseline, with the trades the plan asks for. */
function limit(k: (typeof METRICS)[number], want: number[], got: Metrics, mode: string, baseWaits: number): number {
  const at = (m: (typeof METRICS)[number]) => want[METRICS.indexOf(m)]
  // Each session covered beyond the baseline is one more moved session (maybe to another time, day or
  // therapist).
  const covered = at('uncovered') - got.uncovered
  // A day move saved may become a time move (the repair order: the day moves last).
  if (k === 'time') return at('time') + covered + Math.max(0, at('days') - got.days)
  if (k === 'moved' || k === 'days') return at(k) + covered
  // Generează keeps a re-placed session's time when another therapist is free then, and with it any wait
  // the usual week already had; it adds none beyond those.
  if (k === 'waits' && mode === 'gen') return Math.max(at(k), baseWaits)
  // Generează prefers another therapist at the same time to the same therapist at another time.
  if (k === 'therapist') return Infinity
  return at(k)
}

describe('generator quality on fixed scenarios', () => {
  const rows: string[] = []
  for (const sc of scenarios)
    for (const [mode, opts] of MODES) {
      const label = `${sc.name} ${mode}`
      it(`${label} is no worse than the baseline`, () => {
        const p = generate(sc.base, sc.data, opts)
        const m = measure(sc.base, p, sc.data)
        const got = METRICS.map((k) => m[k])
        rows.push(`${label.padEnd(30)} ${got.map((x) => String(x).padStart(3)).join(' ')}`)
        const want = mode === 'keep' ? KEEP[sc.name] : BASELINE[sc.name]?.[mode === 'gen' ? 0 : 1]
        const baseWaits = validate(sc.base, sc.data).filter((x) => x.code === 'childGap').length
        // Keeping the therapist, a day move saved may also become a time move (the repair order: the day moves last).
        const keepLimit = (k: (typeof METRICS)[number]) =>
          want![METRICS.indexOf(k)] + (k === 'time' ? Math.max(0, want![METRICS.indexOf('days')] - m.days) : 0)
        if (want) METRICS.forEach((k) => expect(m[k], `${label} ${k}`).toBeLessThanOrEqual(mode === 'keep' ? keepLimit(k) : limit(k, want, m, mode, baseWaits)))
        expect(m.hard).toBe(0)
        // keepTherapist: only a session that had to move (an absence, a block) may get another therapist.
        if (mode === 'keep')
          for (const i of p.filter((i) => i.status === 'moved' && i.reasons.every((r) => COMFORT.includes(r))))
            expect(i.session.therapistId, `${label} ${i.from!.id}`).toBe(i.from!.therapistId)
        // explainUncovered agrees with generate: an uncovered session has no slot that bends nothing.
        const week = placedSessions(p)
        for (const item of p.filter((i) => i.status === 'uncovered'))
          expect(explainUncovered(item.session, week, sc.data).nearest?.bends ?? ['none'], `${label} ${item.session.id}`).not.toEqual([])
      })
    }
  it('logs the table', () => {
    const table = `${''.padEnd(30)} ${METRICS.map((k) => k.slice(0, 3)).join(' ')}\n${rows.join('\n')}\n`
    if (process.env.QUALITY_LOG) writeFileSync(process.env.QUALITY_LOG, table)
  })
})
