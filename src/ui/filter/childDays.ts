import { DAYS } from '../../model'
import type { Minutes, Proposal, ProposalItem, ProposalStatus, Session, Week } from '../../model'

export type Entry =
  | { kind: 'session'; session: Session; status: ProposalStatus }
  /** Time the child waits between two placed sessions. */
  | { kind: 'gap'; start: Minutes; end: Minutes }

/**
 * One child's sessions for each day (index 0-4), in time order, with the waits between them.
 * With a proposal, its items are listed (uncovered ones too, but they do not close a gap);
 * without one, the base week's sessions are all 'kept'.
 */
export function childDays(childId: string, week: Week, proposal?: Proposal | null): Entry[][] {
  const all: ProposalItem[] = proposal ?? week.sessions.map((session) => ({ session, status: 'kept', reasons: [] }))
  // Items merged by the generator share one session: list it once.
  const items = all.filter((i, k) => all.findIndex((j) => j.session.id === i.session.id) === k)
  return DAYS.map((day) => {
    const mine = items
      .filter((i) => i.session.day === day && i.session.childIds.includes(childId))
      .sort((a, b) => a.session.start - b.session.start)
    const out: Entry[] = []
    let end: Minutes | null = null
    for (const { session, status } of mine) {
      if (status !== 'uncovered') {
        if (end !== null && session.start > end) out.push({ kind: 'gap', start: end, end: session.start })
        end = Math.max(end ?? 0, session.end)
      }
      out.push({ kind: 'session', session, status })
    }
    return out
  })
}
