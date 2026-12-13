import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm, placedSessions } from '../model'
import type { Session } from '../model'
import { gapFixes } from './gaps'
import { generate } from './generate'
import { isHard, validate } from './validate'

describe('gapFixes', () => {
  it('on Demo mic after Optimizează, offers a fix for D.C. Thursday that removes the wait and keeps every hard rule', () => {
    const week = placedSessions(generate(demoWeek, demoData, { optimize: true }))
    const thursday = week.filter((s) => s.day === 3 && s.childIds.includes('dc')).map((s) => [s.start, s.end, s.therapistId])
    expect(thursday).toEqual([[hm(8), hm(10), 'aa'], [hm(14.5), hm(16), 's']])
    const fixes = gapFixes(week, demoData)
    const fix = fixes.find((f) => f.childId === 'dc' && f.day === 3)!
    expect(fix).toBeDefined()
    expect(fix.wait).toBe(hm(4.5))
    // Optimizează could not end it, so the fix bends at least one of its limits.
    expect(fix.bends.length).toBeGreaterThan(0)
    expect(fix.moves.length).toBeGreaterThanOrEqual(1)
    for (const m of fix.moves) expect([m.to.id, m.to.therapistId]).toEqual([m.from.id, m.from.therapistId])
    const after: Session[] = week.map((s) => fix.moves.find((m) => m.from.id === s.id)?.to ?? s)
    const v = validate({ sessions: after }, demoData)
    expect(v.filter((x) => isHard(x.code))).toEqual([])
    expect(v.some((x) => x.code === 'childGap' && x.childId === 'dc' && x.day === 3)).toBe(false)
    // Deterministic, and one fix per child and day with a wait over 30 minutes.
    expect(gapFixes(week, demoData)).toEqual(fixes)
    expect(new Set(fixes.map((f) => `${f.childId}|${f.day}`)).size).toBe(fixes.length)
  })

  it('prefers fewer bends, then fewer minutes moved, and moves no pinned session', () => {
    const at = (id: string, h: number, pinned = false): Session => ({ id, day: 0, start: hm(h), end: hm(h + 1), therapistId: 's', childIds: ['mn'], ...(pinned && { pinned: true as const }) })
    // M.N. 9-10 and 14-15 with Ș. on Monday: no gentle fix ends that wait. 9-10 to 12:30-13:30 bends only
    // bigShift (210 minutes); so do 11:30 and 13:00 together, but that is two moves for the same minutes.
    const free = { ...demoData, blocks: [] }
    const [fix] = gapFixes([at('a', 9), at('b', 14)], free)
    expect(fix.bends).toEqual(['bigShift'])
    expect(fix.moves.map((m) => [m.from.id, m.to.start])).toEqual([['a', hm(12.5)]])
    // With 9-10 pinned, only 14-15 may move: to 10:30, the nearest slot that ends the wait, across 13:00.
    const [pin] = gapFixes([at('a', 9, true), at('b', 14)], free)
    expect(pin.moves.map((m) => [m.from.id, m.to.start])).toEqual([['b', hm(10.5)]])
    expect(pin.bends).toEqual(['bigShift', 'otherHalf'])
  })
})
