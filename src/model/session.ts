import type { Proposal, ReasonCode, Session } from './types'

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

/**
 * Where each placed session that really moved came from, and why, by session id. A merged session has one
 * item per joined part: a part whose old slot lies inside the merged session did not move, so a merge of
 * sessions that stayed put is no move at all.
 */
export function moves(proposal: Proposal): Map<string, { from: Session; reasons: ReasonCode[] }> {
  const inside = (f: Session, s: Session) => f.therapistId === s.therapistId && f.day === s.day && f.start >= s.start && f.end <= s.end
  const out = new Map<string, { from: Session; reasons: ReasonCode[] }>()
  for (const i of proposal)
    if (i.status === 'moved' && i.from && !inside(i.from, i.session) && !out.has(i.session.id)) out.set(i.session.id, { from: i.from, reasons: i.reasons })
  return out
}
