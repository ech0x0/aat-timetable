import { describe, expect, it } from 'vitest'
import { DAYS, demoData, demoWeek, hm, placedSessions } from '../model'
import type { PlannerData, Session } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { applyAccepted, changesByChild } from './accept'
import { balanceWeek, loads, spread } from './balance'
import { waitCost } from './generate'
import { isHard, validate } from './validate'

const shareGap = (sessions: Session[], data: PlannerData) => {
  const s = loads(sessions, data).map((l) => l.share * 100)
  return Math.max(...s) - Math.min(...s)
}
const worstSpread = (sessions: Session[], data: PlannerData) => Math.max(...loads(sessions, data).map((l) => spread(l.days)))
const hard = (sessions: Session[], data: PlannerData) => validate({ sessions }, data).filter((v) => isHard(v.code))
const slots = (sessions: Session[], childId: string) =>
  sessions.filter((s) => s.childIds.includes(childId)).map((s) => `${s.day}|${s.start}|${s.end}|${s.therapistId}`).sort()

describe('balanceWeek (Echilibrează)', () => {
  const p = balanceWeek(demoWeek, demoData)
  const after = placedSessions(p)

  it('on Demo mic brings the shares within 15 points and every therapist\'s days within 2 h', () => {
    expect(shareGap(demoWeek.sessions, demoData)).toBeGreaterThan(30)
    expect(shareGap(after, demoData)).toBeLessThanOrEqual(15)
    expect(worstSpread(after, demoData)).toBeLessThanOrEqual(120)
  })

  it('keeps every hard rule, makes no child wait longer on any day, and moves only with balance reasons', () => {
    expect(hard(after, demoData)).toEqual([])
    for (const c of demoData.children)
      for (const d of DAYS) expect(waitCost(c.id, d, after), `${c.id} d${d}`).toBeLessThanOrEqual(waitCost(c.id, d, demoWeek.sessions))
    for (const i of p.filter((i) => i.status === 'moved')) {
      expect(i.reasons.every((r) => r === 'balance' || r === 'balanceDay')).toBe(true)
      // Another day only where the child already comes, start within 60 minutes.
      if (i.reasons.includes('balanceDay')) {
        expect(demoWeek.sessions.some((s) => s.day === i.session.day && s.childIds.includes(i.session.childIds[0]))).toBe(true)
        expect(Math.abs(i.session.start - i.from!.start)).toBeLessThanOrEqual(60)
      }
    }
    expect(p.map((i) => i.session.id).sort()).toEqual(demoWeek.sessions.map((s) => s.id).sort())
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

  it('is approved per child: most children alone, and unticking any child keeps their sessions and stays valid', () => {
    const changes = changesByChild(demoWeek.sessions, p, demoData)
    const all = changes.map((c) => c.childId)
    expect(changes.filter((c) => !c.linked.length).length).toBeGreaterThan(all.length / 2)
    for (const c of changes) {
      const off = new Set([c.childId, ...c.linked])
      const week = placedSessions(applyAccepted(demoWeek.sessions, p, new Set(all.filter((x) => !off.has(x))), demoData))
      expect(hard(week, demoData)).toEqual([])
      for (const x of all) expect(slots(week, x), x).toEqual(slots(off.has(x) ? demoWeek.sessions : after, x))
    }
  })

  // Demo mare: its therapists are 84-96% full. Of the 180 hand-overs to another compatible therapist at the
  // same time, only 2 are free, and both put G.V. at 100%; no day move keeps every rule. Nothing gets better.
  it('leaves Demo mare as it is', () => {
    expect(balanceWeek(demoLargeWeek, demoLargeData).every((i) => i.status === 'kept')).toBe(true)
  })
})
