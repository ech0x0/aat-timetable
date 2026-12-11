import { describe, expect, it } from 'vitest'
import { CAPS, demoData, demoWeek, STEP } from '../model'
import { generate } from './generate'
import { validate } from './validate'

describe('demo seed', () => {
  it('references known therapists and children, with 30-minute steps', () => {
    const therapistIds = new Set(demoData.therapists.map((t) => t.id))
    const childIds = new Set(demoData.children.map((c) => c.id))
    expect(demoWeek.sessions.length).toBeGreaterThan(0)
    for (const s of demoWeek.sessions) {
      expect(therapistIds.has(s.therapistId)).toBe(true)
      s.childIds.forEach((id) => expect(childIds.has(id)).toBe(true))
      expect(s.start % STEP).toBe(0)
      expect(s.end % STEP).toBe(0)
      expect(s.end).toBeGreaterThan(s.start)
    }
  })

  it('only pairs children with compatible therapists', () => {
    const ok = new Set(demoData.compat.map((c) => `${c.childId}|${c.therapistId}`))
    for (const s of demoWeek.sessions) for (const c of s.childIds) expect(ok.has(`${c}|${s.therapistId}`)).toBe(true)
  })

  it('stays within the contract day caps', () => {
    for (const t of demoData.therapists) {
      for (let day = 0; day < 5; day++) {
        const mins = demoWeek.sessions
          .filter((s) => s.therapistId === t.id && s.day === day)
          .reduce((n, s) => n + s.end - s.start, 0)
        expect(mins).toBeLessThanOrEqual(CAPS[t.contractHours].dayMinutes)
      }
    }
  })
})

describe('engine stubs', () => {
  it('validate and generate accept the demo week', () => {
    expect(validate(demoWeek, demoData)).toEqual([])
    expect(generate(demoWeek, demoData)).toHaveLength(demoWeek.sessions.length)
  })
})
