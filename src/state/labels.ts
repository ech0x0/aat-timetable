// What each undoable step is called in the titles of Anulează and Refă ("Anulează: absența lui L. marți").
// Each label reads the state before the step.
import { DAY_NAMES } from '../model'
import type { Day, Minutes, Session } from '../model/types'
import { sheetTime } from '../ui/grid/layout'
import type { AppState, DemoName, NewSession, View, Who } from './store'
import { absentIn, focus } from './weeks'
import { proposalChanges } from './approval'
import { count } from '../ui/editors/edits'

const dayName = (d: Day) => DAY_NAMES[d].toLowerCase()
const therapistName = (s: AppState, id: string) => s.data.therapists.find((t) => t.id === id)?.name ?? id
const childName = (s: AppState, id: string) => s.data.children.find((c) => c.id === id)?.initials ?? id
const whoName = (s: AppState, who: Who) => ('childId' in who ? childName(s, who.childId) : therapistName(s, who.therapistId))
const when = (day: Day, start: Minutes, end: Minutes) => `${dayName(day)} ${sheetTime(start)}-${sheetTime(end)}`

// "A.S. cu L., marți 9.00-10.00"
const session = (s: AppState, x: NewSession) =>
  `${x.childIds.map((id) => childName(s, id)).join(' + ')} cu ${therapistName(s, x.therapistId)}, ${when(x.day, x.start, x.end)}`
const sessionById = (s: AppState, id: string) => {
  const found = focus(s).week.sessions.find((x) => x.id === id)
  return found ? ` ${session(s, found)}` : ''
}

const WEEKS: Record<View, string> = { usual: 'săptămâna obișnuită', current: 'săptămâna curentă' }

export const labels = {
  // Several days are marked or cleared together, as the first one goes (see markAbsentDays).
  absence: (s: AppState, who: Who, days: Day[]) =>
    `${absentIn(s, who, days[0]) ? 'anularea absenței' : 'absența'} lui ${whoName(s, who)} ${days.map(dayName).join(', ')}`,
  block: (s: AppState, therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind: 'roșu' | 'pauză') => {
    const what = kind === 'pauză' ? (blocked ? 'adăugarea pauzei' : 'ștergerea pauzei') : blocked ? 'blocarea' : 'deblocarea'
    return `${what} ${therapistName(s, therapistId)}, ${when(day, start, end)}`
  },
  addSession: (s: AppState, n: NewSession) => `ședința ${session(s, n)}`,
  removeSession: (s: AppState, id: string) => `eliminarea ședinței${sessionById(s, id)}`,
  unpin: (s: AppState, id: string) => `eliberarea ședinței${sessionById(s, id)}`,
  placeAnyway: (s: AppState, at: Session) => `plasarea oricum a ședinței ${session(s, at)}`,
  moveAnyway: (s: AppState, childId: string, day: Day) => `Mută oricum: așteptarea lui ${childName(s, childId)} ${dayName(day)}`,
  editData: 'modificarea din Date',
  generate: 'propunerea generată',
  optimize: 'propunerea optimizată',
  balance: 'Echilibrează',
  // After Optimizează, how many of the changed children were ticked: "Aprobă 4 din 6 copii".
  approve: (s: AppState) => {
    if (!s.proposal || !s.accepted) return 'aprobarea propunerii'
    const changes = proposalChanges(focus(s))
    return `Aprobă ${changes.filter((c) => s.accepted!.includes(c.childId)).length} din ${count(changes.length, 'copil', 'copii')}`
  },
  discard: 'renunțarea la propunere',
  setView: (view: View) => `trecerea la ${WEEKS[view]}`,
  backToUsual: 'revenirea la săptămâna obișnuită',
  importResult: 'importul din Excel',
  resetDemo: (which: DemoName) => `încărcarea ${which === 'mare' ? 'Demo mare' : 'Demo mic'}`,
}
