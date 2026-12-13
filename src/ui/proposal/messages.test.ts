import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm, placedSessions } from '../../model'
import type { Session } from '../../model'
import { generate } from '../../engine'
import { changeMessages } from './messages'

const s = (id: string, therapistId: string, childIds: string[], day: 0 | 1, h: number, len = 1): Session =>
  ({ id, therapistId, childIds, day, start: hm(h), end: hm(h + len) })

describe('changeMessages', () => {
  it('names only the people whose week changed, with the day as it is now and as it was', () => {
    const before = [s('1', 'l', ['as'], 1, 13), s('2', 's', ['mn'], 0, 9)]
    const after = [s('1', 's', ['as'], 1, 14), s('2', 's', ['mn'], 0, 9)]
    const m = changeMessages(demoData, before, after)
    expect(m.map((x) => x.label)).toEqual(['A.S.', 'terapeut L.', 'terapeut Ș.'])
    expect(m[0].text).toBe('A.S. – modificări în orarul săptămânal:\nMarți: 14:00–15:00 cu terapeut Ș. (înainte: 13:00–14:00 cu terapeut L.)')
    expect(m[1].text).toMatch(/^Terapeut L\. – /)
    expect(m[1].text).toContain('Marți: nicio ședință (înainte: 13:00–14:00 A.S.)')
  })

  it('does not report two back-to-back sessions joined into one as a change', () => {
    const before = [s('1', 's', ['mn'], 0, 9), s('2', 's', ['mn'], 0, 10)]
    expect(changeMessages(demoData, before, [s('1', 's', ['mn'], 0, 9, 2)])).toEqual([])
  })

  it('tells L.\'s families about the Tuesday absence in the demo', () => {
    const data = { ...demoData, blocks: [...demoData.blocks, { therapistId: 'l', day: 1 as const, start: hm(8), end: hm(18, 30), kind: 'absent' as const }] }
    const m = changeMessages(data, demoWeek.sessions, placedSessions(generate(demoWeek, data)))
    expect(m.find((x) => x.label === 'terapeut L.')?.text).toMatch(/Marți: nicio ședință/)
    expect(m.find((x) => x.label === 'A.S.')).toBeDefined()
  })
})
