import type { Session } from './types'

/** The session without its pin (the same object when it has none). */
export function unpinned(s: Session): Session {
  if (!s.pinned) return s
  const { pinned: _, ...rest } = s
  return rest
}
