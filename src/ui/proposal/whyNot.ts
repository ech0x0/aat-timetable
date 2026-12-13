import { DAY_NAMES, formatTime } from '../../model'
import type { PlannerData, ReasonCode, Session } from '../../model'
import type { Explanation } from '../../engine'
import { waitOver } from '../../engine/explain'
import { therapistTotals } from '../../engine/totals'
import { overlaps } from '../../engine/validate'
import { hours } from '../grid/layout'
import { REASON_TAGS } from '../reasons'

const range = (x: { start: number; end: number }) => `${formatTime(x.start)}–${formatTime(x.end)}`
const dayName = (d: number) => DAY_NAMES[d].toLowerCase()

/** A slot "Plasează oricum" offers: where, with whom and what it bends, and whether it is on another day than the session. */
export interface Candidate {
  otherDay: boolean
  text: string
}

/**
 * Plain-Romanian lines for an uncovered session: "De ce nu" per compatible therapist, with the numbers behind
 * each reason, and the nearest slots that only bend a limit. `week` holds the sessions placed around it.
 */
export function whyNot(session: Session, week: Session[], data: PlannerData, ex: Explanation): { lines: string[]; candidates: Candidate[] } {
  const others = week.filter((o) => o.id !== session.id)
  const kids = (ids: string[]) => ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const name = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id
  const totals = (s: Session) => {
    const t = data.therapists.find((x) => x.id === s.therapistId)
    return t && therapistTotals({ sessions: [...others, s] }, t)
  }
  const wait = (s: Session) => `${kids(s.childIds)} ar aștepta ${waitOver(s, others) + 30} min între ședințe`

  const part = (s: Session, code: ReasonCode): string => {
    const tot = totals(s)
    switch (code) {
      case 'blocked': {
        const b = data.blocks.find((b) => b.therapistId === s.therapistId && b.day === s.day && overlaps(b, s))
        return b ? `${b.kind === 'pauză' ? 'în pauză' : 'blocat'} ${range(b)}` : 'timp blocat'
      }
      case 'therapistOverlap': {
        const o = others.find((o) => o.therapistId === s.therapistId && o.day === s.day && overlaps(o, s))
        return o ? `ocupat ${range(o)}` : 'ocupat'
      }
      case 'childOverlap': {
        const o = others.find((o) => o.day === s.day && overlaps(o, s) && o.childIds.some((c) => s.childIds.includes(c)))
        return o ? `${kids(o.childIds.filter((c) => s.childIds.includes(c)))} are altă ședință ${range(o)}` : 'copilul are altă ședință'
      }
      case 'childUnavailable':
        return s.childIds.map((id) => {
          const windows = data.children.find((c) => c.id === id)?.availability.filter((w) => w.day === s.day) ?? []
          return windows.length
            ? `${kids([id])} vine doar ${windows.map(range).join(', ')} ${dayName(s.day)}`
            : `${kids([id])} nu vine ${dayName(s.day)}`
        }).join('; ')
      case 'dailyCap':
        return tot ? `ar lucra ${hours(tot.days[s.day])} h din ${hours(tot.dayCap)} h ${dayName(s.day)}` : 'limita zilnică'
      case 'weeklyCap':
        return tot ? `ar lucra ${hours(tot.week)} h din ${hours(tot.weekCap)} h pe săptămână` : 'limita săptămânală'
      case 'childWait':
        return wait(s)
      default:
        return REASON_TAGS[code].toLowerCase()
    }
  }

  const lines = ex.therapists.length
    ? ex.therapists.map(({ therapistId, reasons, slot }) => {
        const absent = data.blocks.some((b) => b.therapistId === therapistId && b.day === slot.day && b.kind === 'absent')
        const why = absent ? `absent ${dayName(slot.day)}`
          : reasons.length ? reasons.map((r) => part(slot, r)).join('; ')
          : `are loc ${dayName(slot.day)} ${range(slot)}`
        return `${name(therapistId)}: ${why}`
      })
    : [`Niciun terapeut nu este compatibil cu ${kids(session.childIds)}${session.childIds.length > 1 ? ' împreună' : ''}`]

  const candidate = ({ session: n, bends }: Explanation['candidates'][number]) => {
    const tot = totals(n)
    const bend = (code: ReasonCode) =>
      code === 'dailyCap' && tot ? `depășește limita zilnică cu ${hours(tot.days[n.day] - tot.dayCap)} h`
        : code === 'weeklyCap' && tot ? `depășește limita săptămânală cu ${hours(tot.week - tot.weekCap)} h`
        : code === 'childWait' ? wait(n)
        : REASON_TAGS[code].toLowerCase()
    const why = bends.length ? ` (${bends.map(bend).join(', ')})` : ''
    return { otherDay: n.day !== session.day, text: `${dayName(n.day)} ${range(n)} cu ${name(n.therapistId)}${why}` }
  }
  return { lines, candidates: ex.candidates.map(candidate) }
}
