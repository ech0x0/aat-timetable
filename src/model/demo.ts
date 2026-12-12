// Seed transcribed from docs/Date Demo Hackaton AAT.xlsx, sheets "Demo 10 copii" and "Reguli demo".
import { DAY_END, DAY_START, DAYS, PAUSE_MINUTES, hm } from './constants'
import type { Block, Child, Compat, Day, Pause, PlannerData, Session, Therapist, Week } from './types'

const [LUNI, MARTI, MIERCURI, JOI, VINERI] = [0, 1, 2, 3, 4] as const

const therapists: Therapist[] = [
  // The sheet gives no specialty; left empty for the coordinator to fill (milestone 3).
  { id: 'aa', name: 'A.A.', contractHours: 8, specialty: '', room: 'sala 206' },
  { id: 'l', name: 'L.', contractHours: 6, specialty: '', room: 'sala 108' },
  { id: 's', name: 'Ș.', contractHours: 8, specialty: '', room: 'sala 103' },
]

const childInitials = ['A.C.', 'A.M.', 'A.R.', 'A.S.', 'D.B.', 'D.C.', 'M.B.', 'M.N.', 'N.D.', 'R.A.']
const childId = (initials: string) => initials.replace(/\./g, '').toLowerCase()

const children: Child[] = childInitials.map((initials) => ({
  id: childId(initials),
  initials,
  // "Reguli demo": all ten children are available Monday-Friday, 08:00-18:30.
  availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })),
}))

// "Reguli demo", section 1: which children each therapist can work with.
const compatByTherapist: Record<string, string[]> = {
  aa: ['A.C.', 'A.M.', 'A.S.', 'D.B.', 'D.C.', 'N.D.'],
  l: ['A.C.', 'A.R.', 'A.S.', 'D.B.', 'M.B.', 'N.D.', 'R.A.'],
  s: ['A.C.', 'A.R.', 'A.M.', 'A.S.', 'D.C.', 'M.B.', 'M.N.', 'N.D.', 'R.A.'],
}
const compat: Compat[] = Object.entries(compatByTherapist).flatMap(([therapistId, list]) =>
  list.map((initials) => ({ childId: childId(initials), therapistId })),
)

// "Reguli demo", section 3.
const groups = {
  allowed: [
    ['a c', 'a s'],
    ['a c', 'n d'],
    ['a s', 'n d'],
    ['a c', 'a s', 'n d'],
  ].map((g) => g.map((i) => i.replace(' ', ''))),
  forbidden: [['db', 'dc']],
}

// Cell text such as "9.00-10.00 D.B." or "13.30 - 14.30 A.S." becomes a session.
function parse(therapistId: string, day: Day, text: string): Session {
  const m = text.match(/^(\d+)\.(\d\d)\s*-\s*(\d+)\.(\d\d)\s+([A-ZȘ]\.[A-ZȘ]\.)/)
  if (!m) throw new Error(`Bad session text: ${text}`)
  const start = hm(+m[1], +m[2])
  return {
    id: `${therapistId}-${day}-${start}`,
    day,
    start,
    end: hm(+m[3], +m[4]),
    therapistId,
    childIds: [childId(m[5])],
  }
}

const sheet: Record<string, Record<Day, string[]>> = {
  aa: {
    [LUNI]: ['9.00-10.00 D.B.', '15.00-16.00 A.C.', '17.00-17.30 D.C.'],
    [MARTI]: ['12.30-13.30 A.M.', '14.30-15.00 A.S.'],
    [MIERCURI]: ['11.00-12.00 N.D.', '12.30-15.00 A.M.', '15.00-16.00 A.C.'],
    [JOI]: ['8.00-10.00 D.C.', '15.00-16.00 A.S.'],
    [VINERI]: ['11.00-12.00 N.D.', '14.00-15.30 A.S.'],
  },
  l: {
    [LUNI]: ['11.00-12.00 D.B.', '13.00-15.00 A.C.', '15.00-16.00 R.A.'],
    [MARTI]: ['13.30-14.30 A.S.'],
    [MIERCURI]: ['9.00-10.00 N.D.', '10.00-12.00 D.B.', '13.30-14.30 A.R.'],
    [JOI]: ['13.00-15.00 M.B.'],
    [VINERI]: ['10.00-11.00 N.D.', '13.30-15.30 A.R.'],
  },
  s: {
    [LUNI]: ['9.00-11.30 M.N.', '13.00-15.00 A.R.', '15.00-16.00 D.C.'],
    [MARTI]: ['9.00-11.00 N.D.', '11.00-12.30 M.N.', '14.00-15.30 A.M.', '15.30-16.00 A.S.', '17.00-18.00 D.C.'],
    [MIERCURI]: ['9.00-10.00 M.B.', '10.00-11.00 M.N.', '12.00-12.30 M.B.', '13.00-14.30 A.C.', '14.30-15.30 A.R.'],
    [JOI]: ['11.00-12.30 M.N.', '14.30-16.00 D.C.', '16.30-17.30 R.A.'],
    [VINERI]: ['9.00-10.00 N.D.', '10.00-12.00 M.N.', '12.30-13.00 N.D.'],
  },
}

const sessions: Session[] = Object.entries(sheet).flatMap(([therapistId, days]) =>
  DAYS.flatMap((day) => days[day].map((text) => parse(therapistId, day, text))),
)

const block = (therapistId: string, day: Day, start: number, end: number, kind: Block['kind']): Block => ({
  therapistId,
  day,
  start,
  end,
  kind,
})

// Blocks. The sheet draws red cells without a time; the times below are inferred from the shift
// window written in each therapist's totals row (e.g. L. Luni "10.00-16.00": red from 16:00 on,
// and nothing before 10:00). Red cells with no window (A.A. Joi) start at the previous session's end.
// "pauză" cells become fixed pauses where the surrounding sessions leave exactly that gap: L. Luni 12:00-13:00
// and Ș. Miercuri 12:30-13:00. The others (A.A. Joi, L. Marți, Ș. Luni/Marți/Vineri) have no
// inferable time: they are flexible 30-minute pauses (`pauses` below) whose time the generator picks.
const blocks: Block[] = [
  block('aa', JOI, hm(16), DAY_END, 'roșu'),
  // L. windows: Luni 10-16, Marți 9-15, Miercuri 9-15, Joi 9-15, Vineri 10-16.
  ...([
    [LUNI, 10, 16],
    [MARTI, 9, 15],
    [MIERCURI, 9, 15],
    [JOI, 9, 15],
    [VINERI, 10, 16],
  ] as [Day, number, number][]).flatMap(([day, from, to]) => [
    block('l', day, DAY_START, hm(from), 'roșu'),
    block('l', day, hm(to), DAY_END, 'roșu'),
  ]),
  block('l', LUNI, hm(12), hm(13), 'pauză'),
  // Ș. windows: Joi 11.00-17.30, Vineri "până la 17.00".
  block('s', JOI, DAY_START, hm(11), 'roșu'),
  block('s', JOI, hm(17, 30), DAY_END, 'roșu'),
  block('s', VINERI, hm(17), DAY_END, 'roșu'),
  block('s', MIERCURI, hm(12, 30), hm(13), 'pauză'),
]

const pauses: Pause[] = [
  { therapistId: 'aa', day: JOI, minutes: PAUSE_MINUTES },
  { therapistId: 'l', day: MARTI, minutes: PAUSE_MINUTES },
  { therapistId: 's', day: LUNI, minutes: PAUSE_MINUTES },
  { therapistId: 's', day: MARTI, minutes: PAUSE_MINUTES },
  { therapistId: 's', day: VINERI, minutes: PAUSE_MINUTES },
]

export const demoData: PlannerData = { therapists, children, compat, groups, blocks, pauses }
export const demoWeek: Week = { sessions }
