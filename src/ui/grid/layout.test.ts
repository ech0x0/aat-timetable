import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../../model'
import type { Block, Proposal, Session } from '../../model'
import { dayColumn, extendSelection, freeRun, hours, pinnedProblems, ROWS, sheetTime, slotLabel, splitRed } from './layout'

const rowsCovered = (cells: { span: number }[]) => cells.reduce((n, c) => n + c.span, 0)

describe('dayColumn', () => {
  it('lays out L. on Monday: red before 10, sessions, pauză, red from 16', () => {
    const cells = dayColumn('l', 0, demoWeek, demoData)
    expect(rowsCovered(cells)).toBe(ROWS)
    expect(cells.map((c) => [c.kind, c.span])).toEqual([
      ['roșu', 4],
      ['empty', 1],
      ['empty', 1],
      ['session', 2],
      ['pauză', 2],
      ['session', 4],
      ['session', 2],
      ['roșu', 5],
    ])
  })

  it('renders an absence as one cell over the whole day', () => {
    const data = { ...demoData, blocks: [{ therapistId: 'l', day: 1 as const, start: hm(8), end: hm(18, 30), kind: 'absent' as const }] }
    expect(dayColumn('l', 1, demoWeek, data)).toEqual([{ row: 0, span: ROWS, kind: 'absent' }])
  })

  it('places a moved session at its new slot and a ghost and uncovered marker at old slots', () => {
    const absent: Block = { therapistId: 'l', day: 1, start: hm(8), end: hm(18, 30), kind: 'absent' }
    const data = { ...demoData, blocks: [absent] }
    const s = (id: string, day: 0 | 1, h: number, therapistId = 'l'): Session =>
      ({ id, day, start: hm(h), end: hm(h + 1), therapistId, childIds: ['x'] })
    const from = s('a', 1, 9)
    const moved = s('a', 0, 14, 'aa')
    const lost = s('b', 1, 11)
    const proposal: Proposal = [
      { session: moved, status: 'moved', from, reasons: ['blocked'] },
      { session: lost, status: 'uncovered', reasons: ['noFreeSlot'] },
    ]
    // L.'s absent Tuesday keeps both markers, the absence split around them.
    expect(dayColumn('l', 1, demoWeek, data, proposal).map((c) => [c.kind, c.row, c.span])).toEqual([
      ['absent', 0, 2],
      ['ghost', 2, 2],
      ['absent', 4, 2],
      ['uncovered', 6, 2],
      ['absent', 8, 13],
    ])
    const ghost = dayColumn('l', 1, demoWeek, data, proposal)[1]
    expect(ghost.kind === 'ghost' && ghost.to).toBe(moved)
    // The moved session sits in A.A.'s Monday column at 14.00, carrying its origin.
    const cell = dayColumn('aa', 0, demoWeek, data, proposal).find((c) => c.kind === 'session')
    expect(cell).toMatchObject({ row: 12, span: 2, session: moved, from })
    expect(slotLabel(from)).toBe('Ma 9.00')
  })

  it('formats sheet times and hours', () => {
    expect(sheetTime(hm(9, 30))).toBe('9.30')
    expect(hours(90)).toBe('1,5')
    expect(hours(60)).toBe('1')
  })
})

describe('pinnedProblems', () => {
  // A.A. is red on Thursday from 16.00.
  const child = demoData.children.find((c) => demoData.compat.some((p) => p.childId === c.id && p.therapistId === 'aa'))!.id
  const pin = (start: number, extra: Partial<Session> = {}): Session =>
    ({ id: `p${start}`, day: 3, start, end: start + 30, therapistId: 'aa', childIds: [child], pinned: true, ...extra })

  it('lists the hard rules a pinned session breaks', () => {
    const week = { sessions: [...demoWeek.sessions, pin(hm(16))] }
    expect(pinnedProblems(week, demoData).get(`p${hm(16)}`)).toContain('blocked')
  })

  it('leaves out unpinned sessions and pinned ones that break nothing', () => {
    const broken = { ...pin(hm(16)), pinned: undefined }
    const [first, ...rest] = demoWeek.sessions
    const week = { sessions: [{ ...first, pinned: true as const }, ...rest, broken] }
    expect(pinnedProblems(week, demoData).size).toBe(0)
  })
})

describe('pinnedProblems: daily limit', () => {
  // L. may work 5 h a day and has 4 h on Monday; 8.00-10.00 is red, 17.30-18.00 too.
  const child = demoData.children[0].id
  const at = (start: number, end: number, pinned?: true): Session => ({ id: `x${start}`, day: 0, start, end, therapistId: 'l', childIds: [child], ...(pinned && { pinned }) })

  it('marks the pinned session that takes the day over the limit, even when it is not the last one', () => {
    const pin = at(hm(8), hm(10), true)
    expect(pinnedProblems({ sessions: [...demoWeek.sessions, pin] }, demoData).get(pin.id)).toContain('dailyCap')
  })

  it('does not mark a last pinned session when the day was already over without it', () => {
    const pin = at(hm(17, 30), hm(18), true)
    const week = { sessions: [...demoWeek.sessions, at(hm(8), hm(10)), pin] }
    expect(pinnedProblems(week, demoData).get(pin.id) ?? []).not.toContain('dailyCap')
  })
})

describe('selection', () => {
  // L. on Monday: red rows 0-3, empty 4-5, a session from row 6.
  const cells = splitRed(dayColumn('l', 0, demoWeek, demoData))

  it('splitRed gives every red row its own cell', () => {
    expect(cells.slice(0, 4).map((c) => [c.kind, c.row, c.span])).toEqual([0, 1, 2, 3].map((r) => ['roșu', r, 1]))
  })

  it('freeRun spans empty and red rows and stops at sessions and pauses', () => {
    expect(freeRun(cells, 1)).toEqual({ first: 0, last: 5 })
    expect(freeRun(cells, 6)).toBeNull()
  })

  it('extendSelection clamps to the run and orders the ends', () => {
    expect(extendSelection({ first: 0, last: 5 }, 3, 9)).toEqual({ from: 3, to: 5 })
    expect(extendSelection({ first: 0, last: 5 }, 3, 1)).toEqual({ from: 1, to: 3 })
  })
})
