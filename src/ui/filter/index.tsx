import { useState } from 'react'
import { exportPersonTimetable } from '../../excel'
import { DAY_NAMES, DAYS } from '../../model'
import type { PlannerData, Proposal, Week } from '../../model'
import { hours, sheetTime, shownWeek } from '../grid/layout'
import { saveBlob, today } from '../toolbar/helpers'
import { childDays } from './childDays'

interface Props {
  data: PlannerData
  /** The base week; with a proposal open, the proposal is listed instead. */
  week: Week
  proposal?: Proposal | null
  /** Selected child, or '' for none. */
  childId: string
  onSelect: (childId: string) => void
}

const MAX_GAP = 30
const duration = (m: number) => (m < 60 ? `${m} min` : `${hours(m)} h`)

/**
 * Filter by child: pick a child to see their week day by day, across therapists, with the waits
 * between sessions. The parent passes the same childId to the grid as highlightChildId.
 */
export function ChildFilter({ data, week, proposal, childId, onSelect }: Props) {
  const child = data.children.find((c) => c.id === childId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // The child's own timetable for the week on screen (the proposal, if one is open), to send to the family.
  async function exportChild() {
    if (!child) return
    setBusy(true)
    setError('')
    try {
      saveBlob(await exportPersonTimetable(data, shownWeek(week, proposal), { kind: 'child', id: child.id }), `orar-${child.initials}-${today()}.xlsx`)
    } catch (e) {
      setError(`Exportul orarului nu a reușit: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }
  const days = child ? childDays(child.id, week, proposal) : []
  const therapist = (id: string) => data.therapists.find((t) => t.id === id)
  const initials = (ids: string[]) => ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(', ')
  const total = child
    ? shownWeek(week, proposal)
        .sessions.filter((s) => s.childIds.includes(child.id))
        .reduce((a, s) => a + s.end - s.start, 0)
    : 0

  return (
    <section className="child-filter" aria-labelledby="child-filter-title">
      <h2 id="child-filter-title">Programul unui copil</h2>
      <label className="child-filter__pick">
        Copil{' '}
        <select value={child ? childId : ''} onChange={(e) => onSelect(e.target.value)}>
          <option value="">— alegeți un copil —</option>
          {data.children.map((c) => (
            <option key={c.id} value={c.id}>{c.initials}</option>
          ))}
        </select>
      </label>
      {child && (
        <button className="btn child-filter__export" aria-busy={busy} disabled={busy} onClick={() => void exportChild()}>
          {busy ? 'Se exportă…' : 'Exportă orarul'}
        </button>
      )}
      {error && <p className="child-filter__error" role="alert">{error}</p>}
      {child && (
        <>
          <p className="child-filter__total">
            {child.initials}: {hours(total)} h pe săptămână{proposal ? ' (în propunere)' : ''}
            {child.weeklyMinutes ? `, ținta este ${hours(child.weeklyMinutes)} h` : ''}
            {child.weeklyMinutes && total < child.weeklyMinutes && (
              <span className="child-filter__short"> — lipsesc {hours(child.weeklyMinutes - total)} h</span>
            )}
          </p>
          <ol className="child-filter__days">
            {DAYS.map((d) => (
              <li key={d} className="child-filter__day">
                <h3>{DAY_NAMES[d]}</h3>
                {days[d].length === 0 ? (
                  <p className="child-filter__none">Nicio ședință.</p>
                ) : (
                  <ul className="child-filter__list">
                    {days[d].map((e) => {
                      if (e.kind === 'gap') {
                        const long = e.end - e.start > MAX_GAP
                        return (
                          <li key={`g${e.start}`} className={long ? 'child-filter__gap child-filter__gap--long' : 'child-filter__gap'}>
                            Așteaptă {duration(e.end - e.start)} ({sheetTime(e.start)}-{sheetTime(e.end)})
                            {long && ', peste 30 min'}
                          </li>
                        )
                      }
                      const { session: s, status } = e
                      const t = therapist(s.therapistId)
                      const others = s.childIds.filter((id) => id !== child.id)
                      return (
                        <li key={s.id} className={status === 'kept' ? 'child-filter__session' : `child-filter__session child-filter__session--${status}`}>
                          {sheetTime(s.start)}-{sheetTime(s.end)} {t?.name ?? s.therapistId}
                          {t?.room && ` (${t.room})`}
                          {others.length > 0 && `, în grup cu ${initials(others)}`}
                          {status === 'moved' && ', mutată'}
                          {status === 'uncovered' && ', neacoperită'}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
