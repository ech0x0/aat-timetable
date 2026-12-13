import { describe, expect, it } from 'vitest'
import type { Day } from '../../model'
import { absenceDays, historyKey } from './helpers'

describe('absenceDays', () => {
  const absentOn = (...days: Day[]) => (d: Day) => days.includes(d)
  it('marks the picked days not yet absent', () => {
    expect(absenceDays([0, 1, 2, 3], absentOn(1))).toEqual({ clear: false, days: [0, 2, 3] })
  })
  it('clears them all once every picked day is absent', () => {
    expect(absenceDays([1, 2], absentOn(1, 2, 4))).toEqual({ clear: true, days: [1, 2] })
  })
})

describe('historyKey', () => {
  const page = { closest: () => null }
  const field = { closest: (sel: string) => (sel.includes('input') ? {} : null) }
  const keys = (key: string, mods: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean } = {}, target: unknown = page) =>
    ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods, target: target as EventTarget })
  it('undoes on Ctrl+Z or ⌘Z and redoes on Ctrl+Y or Ctrl+Shift+Z', () => {
    expect(historyKey(keys('z', { ctrlKey: true }))).toBe('undo')
    expect(historyKey(keys('z', { metaKey: true }))).toBe('undo')
    expect(historyKey(keys('y', { ctrlKey: true }))).toBe('redo')
    expect(historyKey(keys('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo')
  })
  it('ignores other keys, plain Z, AltGr and typing in a field or editable text', () => {
    expect(historyKey(keys('z'))).toBeNull()
    expect(historyKey(keys('s', { ctrlKey: true }))).toBeNull()
    expect(historyKey(keys('z', { ctrlKey: true, altKey: true }))).toBeNull()
    expect(historyKey(keys('z', { ctrlKey: true }, field))).toBeNull()
    expect(historyKey(keys('z', { ctrlKey: true }, { isContentEditable: true, closest: () => null }))).toBeNull()
  })
})
