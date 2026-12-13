import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm, placedSessions } from '../model'
import type { Day, PlannerData, Proposal, Session, Week } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { applyAccepted, changesByChild } from './accept'
import { generate } from './generate'
import { isHard, validate } from './validate'

/** Each child's sessions as comparable strings. */
const slots = (sessions: Session[], childId: string) =>
  sessions.filter((s) => s.childIds.includes(childId)).map((s) => `${s.day}|${s.start}|${s.end}|${s.therapistId}`).sort()

describe('per-child approval', () => {
  it('on Demo mic, unticking one child keeps their sessions exactly as before, applies the others, and stays valid', () => {
    const p = generate(demoWeek, demoData, { optimize: true })
    const changes = changesByChild(demoWeek.sessions, p)
    expect(changes.length).toBeGreaterThan(1)
    expect(changes.some((c) => c.wait.after < c.wait.before)).toBe(true)
    const all = changes.map((c) => c.childId)
    for (const c of changes) {
      // Linking is symmetric.
      for (const l of c.linked) expect(changes.find((x) => x.childId === l)!.linked).toContain(c.childId)
      const off = new Set([c.childId, ...c.linked])
      const week = placedSessions(applyAccepted(demoWeek.sessions, p, new Set(all.filter((x) => !off.has(x)))))
      expect(validate({ sessions: week }, demoData).filter((v) => isHard(v.code))).toEqual([])
      for (const x of all)
        expect(slots(week, x), x).toEqual(slots(off.has(x) ? demoWeek.sessions : placedSessions(p), x))
    }
    // Everything ticked is the proposal; nothing ticked is the base week.
    expect(slots(placedSessions(applyAccepted(demoWeek.sessions, p, new Set(all))), all[0])).toEqual(slots(placedSessions(p), all[0]))
    expect(placedSessions(applyAccepted(demoWeek.sessions, p, new Set())).sort((a, b) => a.id.localeCompare(b.id)))
      .toEqual([...demoWeek.sessions].sort((a, b) => a.id.localeCompare(b.id)))
  })

  it('never breaks a hard rule, whichever children are ticked, after absences and with load balancing', () => {
    const absent = (data: PlannerData, therapistId: string, day: Day): PlannerData => ({
      ...data,
      blocks: [...data.blocks, { therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' }],
    })
    const cases: [Week, PlannerData][] = [
      ...DAYS.map((d): [Week, PlannerData] => [demoWeek, absent(demoData, 'l', d)]),
      ...DAYS.map((d): [Week, PlannerData] => [demoWeek, absent(demoData, 's', d)]),
      [demoLargeWeek, absent(demoLargeData, 'dm', 4)],
      [demoLargeWeek, absent(demoLargeData, 'cp', 2)],
    ]
    for (const [base, data] of cases)
      for (const opts of [{ optimize: true }, { optimize: true, keepTherapist: false }]) {
        const p = generate(base, data, opts)
        const all = changesByChild(base.sessions, p).map((c) => c.childId)
        // Each child alone, and everyone but that child.
        for (const c of all)
          for (const accepted of [[c], all.filter((x) => x !== c)]) {
            const week = placedSessions(applyAccepted(base.sessions, p, new Set(accepted)))
            expect(validate({ sessions: week }, data).filter((v) => isHard(v.code)), `${c} ${accepted.length}`).toEqual([])
          }
      }
  })

  const at = (id: string, h: number, childId: string, therapistId = 't'): Session => ({ id, day: 0, start: hm(h), end: hm(h + 1), therapistId, childIds: [childId] })
  const move = (from: Session, h: number, reasons: Proposal[number]['reasons'] = ['shortenGap']): Proposal[number] =>
    ({ session: { ...from, start: hm(h), end: hm(h + 1) }, status: 'moved', from, reasons })

  it('links children whose moves need each other, both ways, and applies them together', () => {
    // A. moves into B.'s old slot with the same therapist: refusing B. alone would double-book it.
    const [a, b, c] = [at('a1', 11, 'a'), at('b1', 9, 'b'), at('c1', 14, 'c', 'u')]
    const base = [a, b, c]
    const p: Proposal = [move(a, 9), move(b, 10), move(c, 15)]
    const changes = changesByChild(base, p)
    expect(changes.map((x) => [x.childId, x.linked])).toEqual([['a', ['b']], ['b', ['a']], ['c', []]])
    const week = (accepted: string[]) => placedSessions(applyAccepted(base, p, new Set(accepted)))
    // Ticking A. alone brings B. with it; C. stays as it was.
    expect(week(['a'])).toEqual([p[0].session, p[1].session, c])
    expect(week(['c'])).toEqual([a, b, p[2].session])
  })

  it('always applies a change to a session that broke a rule, and whatever would clash with it', () => {
    // B.'s session had to move (its therapist is away) into the slot A. left for a shorter wait.
    const [a, b] = [at('a1', 9, 'a'), at('b1', 14, 'b')]
    const p: Proposal = [move(a, 10), move(b, 9, ['blocked'])]
    expect(changesByChild([a, b], p).map((x) => x.linked)).toEqual([['b'], ['a']])
    expect(placedSessions(applyAccepted([a, b], p, new Set()))).toEqual([p[0].session, p[1].session])
  })

  it('links hand-overs between therapists only where a cap needs it, given the data', () => {
    // T. (5 h a day) is full on Monday: X. may come to T. only with A. leaving. Z. moves to Tuesday with U.
    const full = ['a', 'b', 'c', 'd', 'e'].map((c, k) => at(`${c}1`, 8 + k, c))
    const [x, z] = [at('x1', 15, 'x', 'u'), at('z1', 16, 'z', 'u')]
    const base = [...full, x, z]
    const p: Proposal = [
      { session: { ...full[0], therapistId: 'u' }, status: 'moved', from: full[0], reasons: ['balance'] },
      ...full.slice(1).map((session) => ({ session, status: 'kept' as const, reasons: [] })),
      { session: { ...x, therapistId: 't' }, status: 'moved', from: x, reasons: ['balance'] },
      { session: { ...z, day: 1 }, status: 'moved', from: z, reasons: ['balanceDay'] },
    ]
    const data = { ...demoData, therapists: [{ id: 't', name: 'T.', contractHours: 6, specialty: '', room: '' }, { id: 'u', name: 'U.', contractHours: 8, specialty: '', room: '' }] } satisfies PlannerData
    expect(changesByChild(base, p, data).map((c) => [c.childId, c.linked])).toEqual([['a', ['x']], ['x', ['a']], ['z', []]])
    // Without the data the caps are unknown: every change moving U.'s Monday minutes goes together.
    expect(changesByChild(base, p).map((c) => c.linked.length)).toEqual([2, 2, 2])
    expect(placedSessions(applyAccepted(base, p, new Set(['x']), data)).filter((s) => s.therapistId === 't')).toHaveLength(5)
  })

  it("counts a child's waiting before and after", () => {
    const [x, y] = [at('x', 9, 'a'), at('y', 11, 'a')]
    const p: Proposal = [{ session: x, status: 'kept', reasons: [] }, move(y, 10)]
    expect(changesByChild([x, y], p)).toEqual([{ childId: 'a', items: [p[1]], wait: { before: 60, after: 0 }, linked: [] }])
  })
})
