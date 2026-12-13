import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm, placedSessions } from '../../model'
import type { Day, PlannerData, Session } from '../../model'
import { explainUncovered, generate } from '../../engine'
import { whyNot } from './whyNot'

const absent = (d: PlannerData, therapistId: string, day: Day): PlannerData => ({
  ...d,
  blocks: [...d.blocks, { therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' }],
})

describe('whyNot', () => {
  it('says per therapist why not, with numbers, and names the nearest slots, the limit each bends and which are on another day', () => {
    const as14: PlannerData = {
      ...demoData,
      children: demoData.children.map((c) => (c.id === 'as' ? { ...c, availability: DAYS.map((day) => ({ day, start: hm(14), end: DAY_END })) } : c)),
    }
    const data = absent(absent(as14, 'l', 1), 's', 1)
    const week: Session[] = [{ id: 'x', day: 1, start: hm(8), end: hm(14), therapistId: 'aa', childIds: ['ac'] }]
    const s: Session = { id: 'y', day: 1, start: hm(14), end: hm(15), therapistId: 'l', childIds: ['as'] }
    expect(whyNot(s, week, data, explainUncovered(s, week, data))).toEqual({
      lines: ['A.A.: ar lucra 7 h din 6,5 h marți', 'L.: absent marți', 'Ș.: absent marți'],
      candidates: [
        { otherDay: false, text: 'marți 14:00–15:00 cu A.A. (depășește limita zilnică cu 0,5 h)' },
        { otherDay: true, text: 'luni 14:00–15:00 cu L.' },
        { otherDay: true, text: 'luni 14:00–15:00 cu A.A.' },
      ],
    })
  })

  it('names the busy hour, and says so in one line when no therapist is compatible', () => {
    // A.A. is busy all Monday, in two sessions, so only the overlap stands in the way (no cap).
    const week: Session[] = [
      { id: 'x', day: 0, start: hm(8), end: hm(13), therapistId: 'aa', childIds: ['ac'] },
      { id: 'z', day: 0, start: hm(13), end: hm(18, 30), therapistId: 'aa', childIds: ['am'] },
    ]
    const data: PlannerData = { ...demoData, compat: demoData.compat.filter((c) => c.childId !== 'db' || c.therapistId === 'aa') }
    const s: Session = { id: 'y', day: 0, start: hm(10), end: hm(11), therapistId: 'aa', childIds: ['db'] }
    const { lines } = whyNot(s, week, data, explainUncovered(s, week, data))
    expect(lines[0]).toMatch(/^A\.A\.: ocupat 08:00–13:00/)
    const none = { ...data, compat: data.compat.filter((c) => c.childId !== 'db') }
    expect(whyNot(s, week, none, explainUncovered(s, week, none)).lines).toEqual(['Niciun terapeut nu este compatibil cu D.B.'])
  })

  it('names what blocks inside the child\'s window, not the window itself', () => {
    // A.S. only with A.A., only Tuesday and Friday 14:00-16:00; A.A. fills that window with A.S.'s other sessions.
    const data: PlannerData = {
      ...demoData,
      compat: demoData.compat.filter((c) => c.childId !== 'as' || c.therapistId === 'aa'),
      children: demoData.children.map((c) =>
        c.id === 'as' ? { ...c, availability: ([1, 4] as Day[]).map((day) => ({ day, start: hm(14), end: hm(16) })) } : c),
    }
    const p = generate(demoWeek, data)
    const week = placedSessions(p)
    const uncovered = p.filter((i) => i.status === 'uncovered')
    expect(uncovered.length).toBeGreaterThan(0)
    for (const i of uncovered) {
      const [line] = whyNot(i.session, week, data, explainUncovered(i.session, week, data)).lines
      expect(line).toMatch(/^A\.A\.: (ocupat \d\d:\d\d–\d\d:\d\d; A\.S\. are altă ședință|bloc prea lung)/)
      expect(line).not.toMatch(/vine doar/)
    }
  })
})
