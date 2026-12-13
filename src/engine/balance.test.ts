import { describe, expect, it } from 'vitest'
import { DAYS, demoData, demoWeek, hm, placedSessions } from '../model'
import type { PlannerData, Session } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { applyAccepted, changesByChild } from './accept'
import { balanceWeek, loads, spread } from './balance'
import { childMinutes, isHard, validate } from './validate'

const shareGap = (sessions: Session[], data: PlannerData) => {
  const s = loads(sessions, data).map((l) => l.share * 100)
  return Math.max(...s) - Math.min(...s)
}
const worstSpread = (sessions: Session[], data: PlannerData) => Math.max(...loads(sessions, data).map((l) => spread(l.days)))
const hard = (sessions: Session[], data: PlannerData) => validate({ sessions }, data).filter((v) => isHard(v.code))
const warnings = (sessions: Session[], data: PlannerData) => validate({ sessions }, data).filter((v) => !isHard(v.code))
const slots = (sessions: Session[], childId: string) =>
  sessions.filter((s) => s.childIds.includes(childId)).map((s) => `${s.day}|${s.start}|${s.end}|${s.therapistId}`).sort()
const days = (sessions: Session[], childId: string) => new Set(sessions.filter((s) => s.childIds.includes(childId)).map((s) => s.day))
/** Reasons for moving a session that broke no rule. */
const COMFORT = ['shortenGap', 'makeRoom', 'balance', 'balanceDay', 'merged', 'childLongBlock', 'childHours']
const withChildren = (data: PlannerData, f: (c: PlannerData['children'][number]) => object): PlannerData =>
  ({ ...data, children: data.children.map((c) => ({ ...c, ...f(c) })) })

describe('balanceWeek (Echilibrează)', () => {
  const p = balanceWeek(demoWeek, demoData)
  const after = placedSessions(p)

  it('on Demo mic removes every wait over 30 minutes, brings the shares within 10 points and every therapist\'s days within 2 h', () => {
    expect(warnings(demoWeek.sessions, demoData).map((v) => v.code)).toContain('childGap')
    expect(warnings(after, demoData)).toEqual([])
    expect(shareGap(demoWeek.sessions, demoData)).toBeGreaterThan(30)
    expect(shareGap(after, demoData)).toBeLessThanOrEqual(10)
    expect(worstSpread(after, demoData)).toBeLessThanOrEqual(120)
  })

  it('keeps every hard rule, gives no child a new day, and moves only for comfort', () => {
    expect(hard(after, demoData)).toEqual([])
    for (const c of demoData.children) expect([...days(after, c.id)].every((d) => days(demoWeek.sessions, c.id).has(d)), c.id).toBe(true)
    for (const i of p.filter((i) => i.status === 'moved')) expect(i.reasons.every((r) => COMFORT.includes(r)), i.reasons.join()).toBe(true)
    expect(p.map((i) => (i.from ?? i.session).id).sort()).toEqual(demoWeek.sessions.map((s) => s.id).sort())
  })

  it('is deterministic', () => {
    expect(balanceWeek(demoWeek, demoData)).toEqual(p)
  })

  it('leaves pins and groups where they are', () => {
    const pin: Session = { ...demoWeek.sessions.find((s) => s.id === 's-1-540')!, pinned: true }
    const group: Session = { id: 'g', day: 4, start: hm(16), end: hm(17), therapistId: 'aa', childIds: ['ac', 'nd'] }
    const week = { sessions: [...demoWeek.sessions.map((s) => (s.id === pin.id ? pin : s)), group] }
    const q = balanceWeek(week, demoData)
    expect(q.find((i) => i.session.id === pin.id)!.status).toBe('kept')
    expect(q.find((i) => i.session.id === 'g')!.status).toBe('kept')
  })

  it('is approved per child: unticking any child keeps their sessions and stays valid', () => {
    const changes = changesByChild(demoWeek.sessions, p, demoData)
    const all = changes.map((c) => c.childId)
    for (const c of changes) {
      const off = new Set([c.childId, ...c.linked])
      const week = placedSessions(applyAccepted(demoWeek.sessions, p, new Set(all.filter((x) => !off.has(x))), demoData))
      expect(hard(week, demoData)).toEqual([])
      for (const x of all) expect(slots(week, x), x).toEqual(slots(off.has(x) ? demoWeek.sessions : after, x))
    }
  })

  it('splits blocks longer than Max. bloc and makes none', () => {
    const data = withChildren(demoData, () => ({ maxBlockMinutes: 120 }))
    expect(warnings(demoWeek.sessions, data).filter((v) => v.code === 'childLongBlock').length).toBe(2)
    const q = balanceWeek(demoWeek, data)
    const week = placedSessions(q)
    expect(warnings(week, data)).toEqual([])
    expect(hard(week, data)).toEqual([])
    expect(q.some((i) => i.reasons.includes('childLongBlock'))).toBe(true)
  })

  it('adds minutes to a child under their weekly hours, within every hard rule', () => {
    const want = childMinutes(demoWeek, 'as') + 60
    const data = withChildren(demoData, (c) => (c.id === 'as' ? { weeklyMinutes: want } : {}))
    const q = balanceWeek(demoWeek, data)
    const week = placedSessions(q)
    expect(childMinutes({ sessions: week }, 'as')).toBeGreaterThanOrEqual(want)
    expect(warnings(week, data)).toEqual([])
    expect(hard(week, data)).toEqual([])
    expect(q.filter((i) => i.reasons.includes('childHours')).every((i) => i.session.childIds.includes('as'))).toBe(true)
  })

  it('keeps Demo mare valid with no more warnings, in under 3 s', () => {
    const t = Date.now()
    const q = balanceWeek(demoLargeWeek, demoLargeData)
    expect(Date.now() - t).toBeLessThan(3000)
    const week = placedSessions(q)
    expect(hard(week, demoLargeData)).toEqual([])
    expect(warnings(week, demoLargeData).length).toBeLessThanOrEqual(warnings(demoLargeWeek.sessions, demoLargeData).length)
    expect(shareGap(week, demoLargeData)).toBeLessThanOrEqual(shareGap(demoLargeWeek.sessions, demoLargeData))
  })

  it('never moves a session to another day its child does not come', () => {
    for (const d of DAYS) expect(days(after, 'ra').has(d)).toBe(days(demoWeek.sessions, 'ra').has(d))
  })
})
