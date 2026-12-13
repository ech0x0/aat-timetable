import { DAY_NAMES, DAYS, formatTime } from '../../model'
import type { PlannerData, Session } from '../../model'

export interface Message {
  key: string
  label: string
  text: string
}

type Line = { start: number; end: number; who: string }

/** A person's day as the family or therapist reads it: back-to-back time with the same person is one interval. */
function runs(lines: Line[]): Line[] {
  const out: Line[] = []
  for (const l of [...lines].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = out.at(-1)
    if (last && last.who === l.who && last.end === l.start) last.end = l.end
    else out.push({ ...l })
  }
  return out
}

const describe = (lines: Line[]) =>
  lines.length ? lines.map((l) => `${formatTime(l.start)}–${formatTime(l.end)} ${l.who}`).join(', ') : 'nicio ședință'

/**
 * One ready-to-send text per child and per therapist whose week changes from `before` to `after`, listing
 * each changed day as it is now and as it was. Initials, as in the sheet; therapists are written "terapeut A.A."
 * so they are not mistaken for children.
 */
export function changeMessages(data: PlannerData, before: Session[], after: Session[]): Message[] {
  const childName = (id: string) => data.children.find((c) => c.id === id)?.initials ?? id
  const people = [
    ...data.children.map((c) => ({
      key: `child:${c.id}`,
      label: c.initials,
      mine: (s: Session) => s.childIds.includes(c.id),
      who: (s: Session) => `cu terapeut ${data.therapists.find((t) => t.id === s.therapistId)?.name ?? s.therapistId}`,
    })),
    ...data.therapists.map((t) => ({
      key: `therapist:${t.id}`,
      label: `terapeut ${t.name}`,
      mine: (s: Session) => s.therapistId === t.id,
      who: (s: Session) => s.childIds.map(childName).join(' + '),
    })),
  ]
  return people.flatMap(({ key, label, mine, who }) => {
    const day = (list: Session[], d: number) => runs(list.filter((s) => s.day === d && mine(s)).map((s) => ({ start: s.start, end: s.end, who: who(s) })))
    const changed = DAYS.flatMap((d) => {
      const [was, now] = [describe(day(before, d)), describe(day(after, d))]
      return was === now ? [] : [`${DAY_NAMES[d]}: ${now} (înainte: ${was})`]
    })
    return changed.length ? [{ key, label, text: `${label[0].toUpperCase()}${label.slice(1)} – modificări în orarul săptămânal:\n${changed.join('\n')}` }] : []
  })
}
