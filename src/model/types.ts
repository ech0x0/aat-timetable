// Shared data model. Times are minutes since midnight in 30-minute steps; days are 0-4 (Luni-Vineri).

export type Day = 0 | 1 | 2 | 3 | 4
export type Minutes = number

export type ContractHours = 6 | 8

export interface Therapist {
  id: string
  name: string
  contractHours: ContractHours
  specialty: string
  room: string
}

export type BlockKind = 'roșu' | 'pauză' | 'absent'

/** Time nothing may be placed on. An absence is a whole-day block. */
export interface Block {
  therapistId: string
  day: Day
  start: Minutes
  end: Minutes
  kind: BlockKind
}

export interface TimeWindow {
  day: Day
  start: Minutes
  end: Minutes
}

export interface Child {
  id: string
  initials: string
  availability: TimeWindow[]
}

export interface Compat {
  childId: string
  therapistId: string
}

export interface Groups {
  allowed: string[][]
  forbidden: string[][]
}

/** Everything the coordinator edits besides the sessions themselves. */
export interface PlannerData {
  therapists: Therapist[]
  children: Child[]
  compat: Compat[]
  groups: Groups
  blocks: Block[]
}

export interface Session {
  id: string
  day: Day
  start: Minutes
  end: Minutes
  therapistId: string
  childIds: string[]
  note?: string
  /** Placed by hand: generate() never moves it. */
  pinned?: true
}

/** The base week. */
export interface Week {
  sessions: Session[]
  /** Sessions the coordinator approved as uncovered, at their original slot; generate() retries them. */
  unplaced?: Session[]
}

export type ReasonCode =
  | 'blocked' // therapist block (red, break or absence)
  | 'therapistOverlap'
  | 'childOverlap'
  | 'childUnavailable'
  | 'incompatible'
  | 'dailyCap'
  | 'weeklyCap'
  | 'forbiddenGroup'
  | 'childGap' // gap over 30 minutes between a child's sessions
  | 'noFreeSlot'
  | 'balance' // handed to another therapist at the same time, to even out the load
  | 'shortenGap' // moved next to the child's other sessions, so the child waits less

export type ProposalStatus = 'kept' | 'moved' | 'uncovered'

export interface ProposalItem {
  session: Session
  status: ProposalStatus
  /** Original slot, set when status is 'moved'. */
  from?: Session
  reasons: ReasonCode[]
}

export type Proposal = ProposalItem[]

export interface Violation {
  code: ReasonCode
  sessionId: string
  /** Second session involved, e.g. for overlaps. */
  otherSessionId?: string
  therapistId?: string
  childId?: string
  day?: Day
}
