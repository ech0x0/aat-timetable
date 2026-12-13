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
  /** Therapy the child should get each week, in minutes; absent when the coordinator set none. */
  weeklyMinutes?: Minutes
  /** Most therapy the child may get on any one day, in minutes; a hard limit the generator respects. Absent: no limit. */
  dailyMaxMinutes?: Minutes
  /** Longest continuous block of therapy the child can take (back-to-back sessions count as one block), in minutes. Absent: the child's longest block in the base week, at least MIN_DEFAULT_BLOCK. */
  maxBlockMinutes?: Minutes
}

/** A child who does not come on that day; per week, like blocks (marked in the current week). */
export interface ChildAbsence {
  childId: string
  day: Day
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
  /** Flexible pauses from saves made before M9; dropped on load, never used. */
  pauses?: unknown
  /** Days a child does not come, per week like blocks; missing in data saved before they existed. */
  childAbsences?: ChildAbsence[]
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
  | 'groupNotApproved' // several children together who are not an approved group
  | 'groupSplit' // a group that fit nowhere whole, placed as individual sessions (last resort)
  | 'childLongBlock' // back-to-back sessions make a block longer than the child's Max. bloc (a warning; the generator never creates one)
  | 'childDailyCap' // the child would get more than their daily maximum that day
  | 'childAbsent' // the child is marked absent that day
  | 'childGap' // gap over 30 minutes between a child's sessions
  | 'childHours' // the child gets fewer hours in the week than their weekly target (a warning)
  | 'childWait' // the only free slots would leave the child waiting over 30 minutes (why a session stays uncovered)
  | 'noFreeSlot'
  | 'balance' // handed to another therapist at the same time, to even out the load
  | 'makeRoom' // moved (within the gentle limits) to free a slot that removes another child's wait over 30 minutes
  | 'balanceDay' // moved to another day the child already comes, same therapist, to even out a therapist's days
  | 'shortenGap' // moved next to the child's other sessions, so the child waits less
  | 'merged' // joined with the next session of the same children and therapist into one longer session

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
