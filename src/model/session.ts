import type { Proposal, Session } from './types'

/**
 * The sessions a proposal places, each once: items merged by the generator share one session (see
 * mergeRuns in the engine), and the week must hold it once. By id, since a stored proposal comes back
 * from JSON as equal copies, not one shared object.
 */
export const placedSessions = (proposal: Proposal): Session[] => [
  ...new Map(proposal.filter((i) => i.status !== 'uncovered').map((i) => [i.session.id, i.session])).values(),
]

/** The session without its pin (the same object when it has none). */
export function unpinned(s: Session): Session {
  if (!s.pinned) return s
  const { pinned: _, ...rest } = s
  return rest
}
