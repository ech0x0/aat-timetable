// Larger invented dataset: 6 therapists, 20 children. All names and initials are made up.
// The base week is valid (no rule broken) and each therapist stays a little under the caps.
import { DAY_END, DAY_START, DAYS, hm } from './constants'
import type { Block, Child, Compat, Day, PlannerData, Session, Therapist, TimeWindow, Week } from './types'

const [LUNI, MARTI, MIERCURI, JOI, VINERI] = [0, 1, 2, 3, 4] as const

const therapists: Therapist[] = [
  { id: 'bi', name: 'B.I.', contractHours: 8, specialty: 'terapie ABA', room: 'sala 201' },
  { id: 'cp', name: 'C.P.', contractHours: 8, specialty: 'logopedie', room: 'sala 105' },
  { id: 'dm', name: 'D.M.', contractHours: 6, specialty: 'kinetoterapie', room: 'sala de sport' },
  { id: 'er', name: 'E.R.', contractHours: 8, specialty: 'psihopedagogie', room: 'sala 110' },
  { id: 'ft', name: 'F.T.', contractHours: 6, specialty: 'terapie ABA', room: 'sala 202' },
  { id: 'gv', name: 'G.V.', contractHours: 6, specialty: 'logopedie', room: 'sala 106' },
]

const childId = (initials: string) => initials.replace(/\./g, '').toLowerCase()
const every = (start: number, end: number, days: readonly Day[] = DAYS): TimeWindow[] =>
  days.map((day) => ({ day, start, end }))

// Availability: most children come all day; school children only in the afternoon, a few only
// in the morning, and some not on every day.
const availability: Record<string, TimeWindow[]> = {
  'A.B.': every(DAY_START, DAY_END),
  'A.D.': every(DAY_START, DAY_END),
  'B.C.': every(DAY_START, DAY_END),
  'B.M.': every(hm(12), DAY_END), // school in the morning
  'C.F.': every(DAY_START, DAY_END, [LUNI, MARTI, MIERCURI, JOI]), // not on Friday
  'C.L.': every(hm(13), DAY_END), // school in the morning
  'D.A.': every(DAY_START, hm(13)), // kindergarten in the afternoon
  'D.P.': every(DAY_START, DAY_END),
  'E.G.': every(DAY_START, DAY_END, [LUNI, MIERCURI, VINERI]),
  'F.H.': every(hm(12), DAY_END), // school in the morning
  'G.I.': every(DAY_START, hm(14)),
  'I.M.': every(DAY_START, DAY_END),
  'I.S.': every(DAY_START, DAY_END),
  'L.N.': every(hm(14), DAY_END), // school in the morning
  'M.O.': every(DAY_START, DAY_END, [LUNI, MARTI, JOI, VINERI]), // not on Wednesday
  'M.R.': every(DAY_START, hm(13)),
  'N.T.': every(DAY_START, DAY_END),
  'O.V.': every(hm(12), DAY_END), // school in the morning
  'P.Ș.': every(DAY_START, DAY_END),
  'R.T.': [...every(DAY_START, DAY_END, [LUNI, MARTI]), ...every(hm(12), DAY_END, [MIERCURI, JOI, VINERI])],
}

const children: Child[] = Object.entries(availability).map(([initials, windows]) => ({
  id: childId(initials),
  initials,
  availability: windows,
}))

// Each child works with two or three therapists.
const compatByTherapist: Record<string, string[]> = {
  bi: ['A.B.', 'A.D.', 'C.F.', 'D.A.', 'G.I.', 'I.M.', 'M.R.', 'P.Ș.'],
  cp: ['A.B.', 'B.M.', 'C.L.', 'D.P.', 'F.H.', 'I.S.', 'L.N.', 'O.V.', 'R.T.'],
  dm: ['A.D.', 'B.C.', 'D.A.', 'E.G.', 'G.I.', 'M.O.', 'M.R.', 'N.T.'],
  er: ['B.C.', 'C.F.', 'D.P.', 'E.G.', 'I.M.', 'I.S.', 'M.O.', 'N.T.', 'O.V.', 'P.Ș.', 'R.T.'],
  ft: ['B.M.', 'C.L.', 'F.H.', 'I.M.', 'I.S.', 'L.N.', 'O.V.', 'R.T.'],
  gv: ['A.B.', 'A.D.', 'B.C.', 'C.F.', 'D.A.', 'D.P.', 'G.I.', 'M.O.', 'M.R.', 'N.T.', 'P.Ș.'],
}
const compat: Compat[] = Object.entries(compatByTherapist).flatMap(([therapistId, list]) =>
  list.map((initials) => ({ childId: childId(initials), therapistId })),
)

const groups = {
  allowed: [
    ['A.B.', 'A.D.'],
    ['I.M.', 'I.S.'],
    ['C.L.', 'L.N.', 'O.V.'],
  ].map((g) => g.map(childId)),
  forbidden: [['B.C.', 'D.P.'].map(childId)],
}

const block = (therapistId: string, day: Day, start: number, end: number, kind: Block['kind'] = 'roșu'): Block => ({
  therapistId,
  day,
  start,
  end,
  kind,
})

/** Red before and after a therapist's shift on the given days. */
const shift = (therapistId: string, from: number, to: number, days: readonly Day[] = DAYS): Block[] =>
  days.flatMap((day) => [
    ...(from > DAY_START ? [block(therapistId, day, DAY_START, from)] : []),
    ...(to < DAY_END ? [block(therapistId, day, to, DAY_END)] : []),
  ])

const blocks: Block[] = [
  ...shift('bi', DAY_START, hm(16)),
  ...DAYS.map((day) => block('bi', day, hm(12), hm(12, 30), 'pauză')),
  ...shift('cp', hm(10), DAY_END),
  ...DAYS.map((day) => block('cp', day, hm(14), hm(14, 30), 'pauză')),
  ...shift('dm', hm(9), hm(15), [LUNI, MARTI, MIERCURI, JOI]),
  ...shift('dm', hm(12), DAY_END, [VINERI]),
  ...shift('er', hm(8, 30), hm(17)),
  block('er', MIERCURI, hm(8, 30), hm(12)), // team meeting
  ...DAYS.map((day) => block('er', day, hm(13), hm(13, 30), 'pauză')),
  ...shift('ft', hm(12), DAY_END),
  ...shift('gv', DAY_START, hm(14), [LUNI, MARTI, MIERCURI, VINERI]),
  ...shift('gv', hm(12), DAY_END, [JOI]),
]

// The week in the sheet's own notation; "+" joins the children of a group session.
// Weekly hours: B.I. 30,5 · C.P. 30 · D.M. 24 · E.R. 28,5 · F.T. 21 · G.V. 24.
const sheet: Record<string, Record<Day, string[]>> = {
  bi: {
    [LUNI]: ['8.00-10.00 C.F.', '10.00-12.00 D.A.', '12.30-14.30 P.Ș.'],
    [MARTI]: ['9.00-10.00 A.B. + A.D.', '10.00-12.00 C.F.', '12.30-16.00 P.Ș.'],
    [MIERCURI]: ['8.00-10.00 A.B.', '10.00-12.00 D.A.', '12.30-14.30 I.M.'],
    [JOI]: ['8.00-10.00 M.R.', '10.00-12.00 G.I.', '12.30-14.30 P.Ș.'],
    [VINERI]: ['8.00-10.00 D.A.', '10.00-12.00 M.R.', '12.30-14.30 A.D.'],
  },
  cp: {
    [LUNI]: ['10.00-13.00 D.P.', '13.00-14.00 F.H.', '14.30-15.30 B.M.', '15.30-16.30 R.T.'],
    [MARTI]: ['10.00-12.00 A.B.', '12.00-14.00 O.V.', '14.30-15.30 O.V.', '15.30-16.30 L.N.'],
    [MIERCURI]: ['10.00-11.00 A.B.', '11.00-12.00 D.P.', '12.00-14.00 F.H.', '14.30-15.30 B.M.', '15.30-16.30 C.L.'],
    [JOI]: ['10.00-13.00 A.B.', '13.00-14.00 F.H.', '14.30-16.30 F.H.'],
    [VINERI]: ['10.00-11.00 D.P.', '11.00-12.00 I.S.', '12.00-13.00 D.P.', '13.00-14.00 O.V.', '14.30-16.30 L.N.'],
  },
  dm: {
    [LUNI]: ['9.00-10.00 B.C.', '10.00-12.00 E.G.', '12.00-13.00 G.I.', '13.00-14.00 M.O.'],
    [MARTI]: ['9.00-10.00 M.R.', '10.00-12.00 A.D.', '12.00-13.00 G.I.', '13.00-14.00 M.O.'],
    [MIERCURI]: ['9.00-10.00 N.T.', '10.00-12.00 A.D.', '12.00-14.00 B.C.'],
    [JOI]: ['9.00-10.00 G.I.', '10.00-11.00 M.R.', '11.00-12.00 M.O.', '12.00-14.00 N.T.'],
    [VINERI]: ['12.00-13.00 M.R.', '13.00-15.00 M.O.', '15.00-16.00 A.D.'],
  },
  er: {
    [LUNI]: ['8.30-10.00 E.G.', '10.00-11.00 I.M. + I.S.', '11.00-12.30 I.M.', '13.30-16.00 N.T.'],
    [MARTI]: ['8.30-11.30 I.S.', '11.30-13.00 R.T.', '13.30-15.00 R.T.'],
    [MIERCURI]: ['12.00-13.00 D.P.', '13.30-15.00 D.P.', '15.00-16.30 I.M.'],
    [JOI]: ['8.30-11.30 I.S.', '11.30-13.00 C.F.', '13.30-15.00 C.F.'],
    [VINERI]: ['8.30-11.30 E.G.', '11.30-13.00 M.O.', '13.30-15.00 R.T.'],
  },
  ft: {
    [LUNI]: ['12.00-14.00 B.M.', '14.00-16.00 F.H.'],
    [MARTI]: ['12.00-14.00 I.M.', '14.00-16.00 C.L.'],
    [MIERCURI]: ['12.00-14.00 B.M.', '14.00-16.00 L.N.'],
    [JOI]: ['12.00-14.00 R.T.', '15.00-16.00 C.L. + L.N. + O.V.', '16.00-18.00 C.L.'],
    [VINERI]: ['12.00-14.00 I.S.', '14.00-16.00 O.V.'],
  },
  gv: {
    [LUNI]: ['8.00-9.00 B.C.', '9.00-10.00 D.A.', '10.00-11.00 B.C.', '11.00-12.00 G.I.', '12.00-13.00 M.O.'],
    [MARTI]: ['8.00-9.00 M.R.', '9.00-10.00 C.F.', '10.00-11.00 M.R.', '11.00-12.00 G.I.', '12.00-13.00 M.O.'],
    [MIERCURI]: ['8.00-9.00 N.T.', '9.00-10.00 A.D.', '10.00-11.00 N.T.', '11.00-12.00 B.C.', '12.00-13.00 D.A.'],
    [JOI]: ['12.00-14.00 M.O.', '14.00-15.00 N.T.', '15.00-16.00 P.Ș.', '16.00-17.00 A.D.'],
    [VINERI]: ['8.00-11.00 B.C.', '11.00-12.00 D.P.'],
  },
}

const parse = (therapistId: string, day: Day, text: string): Session => {
  const m = text.match(/^(\d+)\.(\d\d)-(\d+)\.(\d\d) (.+)$/)
  if (!m) throw new Error(`Bad session text: ${text}`)
  const start = hm(+m[1], +m[2])
  return { id: `${therapistId}-${day}-${start}`, day, start, end: hm(+m[3], +m[4]), therapistId, childIds: m[5].split(' + ').map(childId) }
}

const sessions: Session[] = Object.entries(sheet).flatMap(([therapistId, days]) =>
  DAYS.flatMap((day) => days[day].map((text) => parse(therapistId, day, text))),
)

export const demoLargeData: PlannerData = { therapists, children, compat, groups, blocks }
export const demoLargeWeek: Week = { sessions }
