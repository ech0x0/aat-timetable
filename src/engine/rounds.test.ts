import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, moves, placedSessions } from '../model'
import type { Proposal, Session, Week } from '../model'
import { applyAccepted, changesByChild } from './accept'
import { balanceWeek } from './balance'
import { generate } from './generate'

/**
 * Repeated runs with per-child approval must settle: approving part of a proposal never invites the next
 * run to undo it (a session going back to a therapist and time it had before), no run proposes more
 * moves than the one before, and the runs reach a week with nothing more to change. Approving every
 * child, the second run finds nothing; approving one child per run takes about one run per child the
 * first proposal changes (6 on Demo mic), plus the run that finds nothing.
 */
const ENGINES: [string, (w: Week) => Proposal][] = [
  ['Optimizează (other therapists allowed)', (w) => generate(w, demoData, { optimize: true, keepTherapist: false })],
  ['Echilibrează', (w) => balanceWeek(w, demoData)],
]
const PICKS: [string, (children: string[]) => string[], number][] = [
  ['every child', (c) => c, 2],
  ['the first child only', (c) => c.slice(0, 1), 10],
  ['the last child only', (c) => c.slice(-1), 10],
]
const place = (s: Session) => `${s.therapistId}|${s.day}|${s.start}`

describe('repeated runs on Demo mic with per-child approval', () => {
  for (const [name, run] of ENGINES)
    for (const [pick, chosen, rounds] of PICKS)
      it(`${name}, approving ${pick}: no session goes back, and the runs settle within ${rounds}`, () => {
        let week: Week = demoWeek
        const seen = new Map(week.sessions.map((s) => [s.id, [place(s)]]))
        let settled = false
        let last = Infinity
        for (let round = 1; round <= rounds && !settled; round++) {
          const p = run(week)
          expect(moves(p).size, `round ${round}`).toBeLessThanOrEqual(last)
          last = moves(p).size
          if (!last) {
            settled = true
            break
          }
          const children = changesByChild(week.sessions, p, demoData).map((c) => c.childId)
          week = { ...week, sessions: placedSessions(applyAccepted(week.sessions, p, new Set(chosen(children)), demoData)) }
          for (const s of week.sessions) {
            const history = seen.get(s.id) ?? []
            if (history.at(-1) === place(s)) continue
            expect(history, `round ${round}: ${s.id} back to ${place(s)}`).not.toContain(place(s))
            seen.set(s.id, [...history, place(s)])
          }
        }
        expect(settled).toBe(true)
      })
})
