import { DAY_NAMES, formatTime } from '../../model'
import type { PlannerData } from '../../model'
import type { ChildChange } from '../../engine'
import { linkedGroups } from '../../state'
import { count } from '../editors/edits'

/** A length of time as the coordinator says it: "1 h 30", "1 h", "30 min", "0". */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return m ? `${m} min` : '0'
  return m ? `${h} h ${m}` : `${h} h`
}

/**
 * One child's changes in plain Romanian: one line per changed session ("marți 15:30 → 13:00, terapeut Ș."),
 * the gain in waiting ("așteptare: 1 h 30 → 0") and the largest shift.
 */
export function describeChange(data: PlannerData, change: ChildChange): { lines: string[]; gain: string | null; shift: string | null } {
  const day = (d: number) => DAY_NAMES[d].toLowerCase()
  const name = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id
  let largest = 0
  let otherDay = false
  const lines = change.items.map(({ session: s, status, from }) => {
    if (status === 'uncovered') return `${day(s.day)} ${formatTime(s.start)} → neplasată`
    if (!from) return `${day(s.day)} ${formatTime(s.start)}, terapeut ${name(s.therapistId)}`
    if (from.day !== s.day) otherDay = true
    // A part merged into a longer session moved only as far as it takes to land inside it.
    else largest = Math.max(largest, s.start - from.start, from.end - s.end, 0)
    const merged = s.end - s.start !== from.end - from.start
    const to = `${from.day !== s.day ? `${day(s.day)} ` : ''}${formatTime(s.start)}${merged ? `–${formatTime(s.end)} (unită)` : ''}`
    const who = from.therapistId === s.therapistId ? name(s.therapistId) : `${name(from.therapistId)} → ${name(s.therapistId)}`
    return `${day(from.day)} ${formatTime(from.start)} → ${to}, terapeut ${who}`
  })
  const { before, after } = change.wait
  return {
    lines,
    gain: before || after ? `așteptare: ${duration(before)} → ${duration(after)}` : null,
    shift: otherDay ? 'cea mai mare mutare: pe altă zi' : largest ? `cea mai mare mutare: ${duration(largest)}` : null,
  }
}

interface Props {
  data: PlannerData
  /** The open proposal's changes, by child (changesByChild). */
  changes: ChildChange[]
  /** The ticked children. */
  accepted: string[]
  /** Ticks or unticks a child; the engine's links decide who goes with it. */
  onToggle: (childId: string, on: boolean) => void
  /** "Bifează tot" or "Debifează tot". */
  onAll: (on: boolean) => void
}

/**
 * After Optimizează: each affected child with their changes and a checkbox, ticked by default. Children whose
 * changes depend on each other share one checkbox. Aprobă applies only the ticked ones.
 */
export function ChildApproval({ data, changes, accepted, onToggle, onAll }: Props) {
  if (!changes.length) return null
  const initials = (id: string) => data.children.find((c) => c.id === id)?.initials ?? id
  const byChild = new Map(changes.map((c) => [c.childId, c]))
  const ticked = changes.filter((c) => accepted.includes(c.childId)).length
  return (
    <section className="approval" aria-labelledby="approval-title">
      <h2 className="approval__title" id="approval-title">
        Modificări pe copii: se aprobă {ticked} din {count(changes.length, 'copil', 'copii')}
      </h2>
      <p className="approval__hint">Bifați copiii ale căror modificări le aprobați. Pentru ceilalți, orarul rămâne exact ca acum.</p>
      <div className="approval__all">
        <button className="btn" onClick={() => onAll(true)} disabled={ticked === changes.length}>Bifează tot</button>
        <button className="btn" onClick={() => onAll(false)} disabled={ticked === 0}>Debifează tot</button>
      </div>
      <ul className="approval__list">
        {linkedGroups(changes).map((group) => {
          const on = group.every((id) => accepted.includes(id))
          return (
            <li key={group.join()} className={on ? 'approval__item' : 'approval__item approval__item--off'}>
              <label className="approval__check">
                <input type="checkbox" checked={on} onChange={(e) => onToggle(group[0], e.target.checked)} />{' '}
                <span className="approval__child">{group.map(initials).join(' + ')}</span>
              </label>
              {group.map((id) => {
                const { lines, gain, shift } = describeChange(data, byChild.get(id)!)
                const others = group.filter((o) => o !== id)
                return (
                  <div key={id} className="approval__changes">
                    {group.length > 1 && <span className="approval__who">{initials(id)}</span>}
                    <ul className="approval__lines">
                      {lines.map((l, i) => <li key={i} className="approval__line">{l}</li>)}
                    </ul>
                    {(gain || shift) && <p className="approval__gain">{[gain, shift].filter(Boolean).join('; ')}</p>}
                    {others.length > 0 && (
                      <p className="approval__linked">se schimbă împreună cu {others.map(initials).join(', ')}</p>
                    )}
                  </div>
                )
              })}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
