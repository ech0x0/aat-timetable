import { DAY_NAMES, formatTime } from '../../model'
import type { PlannerData, Session } from '../../model'
import type { GapFix } from '../../engine'
import { hours } from '../grid/layout'

const range = (x: { start: number; end: number }) => `${formatTime(x.start)}–${formatTime(x.end)}`
// Gentle Optimizează keeps a session on the side of 13:00 it started on.
const afternoon = (s: Session) => s.start >= 13 * 60

/**
 * A long wait's smallest fix in plain Romanian, each move with the limit it bends:
 * "Cea mai mică schimbare: mută 14:30–16:00 (terapeut Ș.) la 12:30–14:00, cu 2 h mai devreme, trece în cealaltă
 * parte a zilei (după ora 13 → înainte de 13)." A moved session of another child names that child.
 */
export function gapFixText(fix: GapFix, data: PlannerData): string {
  const kids = (ids: string[]) => ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const name = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id
  const move = ({ from, to }: GapFix['moves'][number]) => {
    const who = from.childIds.length === 1 && from.childIds[0] === fix.childId ? '' : `${kids(from.childIds)}, `
    const parts = [`mută ${range(from)} (${who}terapeut ${name(from.therapistId)}) la ${range(to)}`]
    if (to.therapistId !== from.therapistId) parts[0] += ` cu ${name(to.therapistId)}`
    if (to.day !== from.day) parts.push(`în altă zi: ${DAY_NAMES[to.day].toLowerCase()}`)
    else if (to.start !== from.start) parts.push(`cu ${hours(Math.abs(to.start - from.start))} h mai ${to.start < from.start ? 'devreme' : 'târziu'}`)
    if (to.day === from.day && afternoon(from) !== afternoon(to)) {
      parts.push(`trece în cealaltă parte a zilei (${afternoon(from) ? 'după ora 13 → înainte de 13' : 'înainte de ora 13 → după 13'})`)
    }
    return parts.join(', ')
  }
  return `Cea mai mică schimbare: ${fix.moves.map(move).join('; ')}.`
}
