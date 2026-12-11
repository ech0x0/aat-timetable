import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../../model'
import { dayColumn, hours, ROWS, sheetTime } from './layout'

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

  it('formats sheet times and hours', () => {
    expect(sheetTime(hm(9, 30))).toBe('9.30')
    expect(hours(90)).toBe('1,5')
    expect(hours(60)).toBe('1')
  })
})
