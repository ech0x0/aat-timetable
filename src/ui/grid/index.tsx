import { DAY_NAMES, DAY_START, DAYS, STEP } from '../../model'
import type { KeyboardEvent } from 'react'
import type { Day, Minutes, PlannerData, Proposal, Session, Therapist, Week } from '../../model'
import { therapistTotals } from '../../engine/totals'
import { dayColumn, hours, ROWS, sheetTime, shownWeek, slotLabel } from './layout'
import type { Cell } from './layout'

interface Props {
  data: PlannerData
  week: Week
  /** When set, the grid shows the proposal: moved sessions amber, with ghosts and uncovered markers at old slots. */
  proposal?: Proposal | null
  /** When set, free and red cells are clickable (paint mode) to toggle a 30-minute red block. */
  onSlotClick?: (therapistId: string, day: Day, start: Minutes) => void
  /** When set, this child's sessions (and their ghost or uncovered slots) get `.tt-session--highlight`. */
  highlightChildId?: string
}

/** The week as the coordinator's Excel sheet: one block of rows per therapist. */
export function Grid(props: Props) {
  const { data, onSlotClick } = props
  return (
    <div className="tt-wrap" tabIndex={0}>
      <table className={onSlotClick ? 'tt tt--paint' : 'tt'}>
        <thead>
          <tr>
            <th className="tt-corner" scope="col">Terapeut</th>
            <th className="tt-time" scope="col">Ora</th>
            {DAYS.map((d) => [
              <th key={`h${d}`} className="tt-hours-head" scope="col">
                <span className="sr-only">Ore {DAY_NAMES[d].toLowerCase()}</span>
              </th>,
              <th key={`d${d}`} className="tt-day" scope="col">{DAY_NAMES[d]}</th>,
            ])}
          </tr>
        </thead>
        {data.therapists.map((t) => (
          <TherapistBlock key={t.id} therapist={t} {...props} />
        ))}
      </table>
    </div>
  )
}

function TherapistBlock({ therapist: t, data, week, proposal, onSlotClick, highlightChildId }: { therapist: Therapist } & Props) {
  const tot = therapistTotals(shownWeek(week, proposal), t)
  const over = ', peste limită'
  // For each day, the cell that starts at each row (rows under a rowspan have none).
  // In paint mode each red row is its own cell, so a click toggles exactly that slot.
  const columns = DAYS.map(
    (d) =>
      new Map(
        dayColumn(t.id, d, week, data, proposal)
          .flatMap((c) =>
            onSlotClick && c.kind === 'roșu'
              ? Array.from({ length: c.span }, (_, i) => ({ ...c, row: c.row + i, span: 1 }))
              : [c],
          )
          .map((c) => [c.row, c]),
      ),
  )
  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const lit = (s: Session) => (highlightChildId && s.childIds.includes(highlightChildId) ? ' tt-session--highlight' : '')
  const text = (s: Session) => `${sheetTime(s.start)}-${sheetTime(s.end)} ${initials(s.childIds)}`
  // "din Ma 13.30", naming the therapist only when the slot is in another therapist's block.
  const slotText = (word: string, slot: Session, here: Session) =>
    `${word} ${slotLabel(slot)}${slot.therapistId === here.therapistId ? '' : ` (${data.therapists.find((x) => x.id === slot.therapistId)?.name ?? slot.therapistId})`}`
  // Free and red cells become keyboard-reachable toggles in paint mode.
  const paint = (day: Day, row: number) => {
    if (!onSlotClick) return {}
    const fire = () => onSlotClick(t.id, day, DAY_START + row * STEP)
    return {
      tabIndex: 0,
      onClick: fire,
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        fire()
      },
    }
  }

  const renderCell = (cell: Cell, day: Day) => {
    const span = cell.span > 1 ? cell.span : undefined
    const key = (k: string) => `${k}${day}`
    let hoursText = ''
    let session
    switch (cell.kind) {
      case 'session': {
        const s = cell.session
        hoursText = hours(s.end - s.start)
        const from = cell.from && slotText('din', cell.from, s)
        session = (
          <td
            key={key('s')}
            className={(from ? 'tt-session tt-session--moved' : 'tt-session') + lit(s)}
            rowSpan={span}
            title={[from, s.note].filter(Boolean).join(' · ') || undefined}
          >
            {text(s)}
            {from && (
              <>
                <span className="sr-only">, mutată</span>
                <span className="tt-session__from">{from}</span>
              </>
            )}
          </td>
        )
        break
      }
      case 'ghost': {
        const to = slotText('mutată în', cell.to, cell.session)
        session = (
          <td key={key('s')} className={`tt-session tt-session--ghost${lit(cell.session)}`} rowSpan={span} title={to}>
            {text(cell.session)}
            <span className="tt-session__from">{to}</span>
          </td>
        )
        break
      }
      case 'uncovered':
        session = (
          <td key={key('s')} className={`tt-session tt-session--uncovered${lit(cell.session)}`} rowSpan={span} title="neacoperită">
            {text(cell.session)}
            <span className="sr-only">, neacoperită</span>
          </td>
        )
        break
      case 'roșu':
        session = (
          <td key={key('s')} className="tt-session tt-session--blocked" rowSpan={span} {...paint(day, cell.row)}>
            <span className="sr-only">blocat</span>
          </td>
        )
        break
      case 'pauză':
        session = <td key={key('s')} className="tt-session tt-session--pause" rowSpan={span}>pauză</td>
        break
      case 'absent':
        session = <td key={key('s')} className="tt-session tt-session--absent" rowSpan={span}>Absent</td>
        break
      default:
        session = (
          <td key={key('s')} className="tt-session" {...paint(day, cell.row)}>
            {onSlotClick && <span className="sr-only">liber</span>}
          </td>
        )
    }
    return [
      <td key={key('h')} className="tt-hours" rowSpan={span}>{hoursText}</td>,
      session,
    ]
  }

  return (
    <tbody className="tt-block">
      <tr className="tt-totals">
        <th className={tot.weekOver ? 'tt-week tt-total--over' : 'tt-week'} scope="row">
          {hours(tot.week)} / {hours(tot.weekCap)}
          {tot.weekOver && <span className="sr-only">{over}</span>}
        </th>
        <td className="tt-time" />
        {DAYS.map((d) => {
          const cls = tot.dayOver[d] ? ' tt-total--over' : ''
          return [
            <td key={`t${d}`} className={`tt-total${cls}`}>{hours(tot.days[d])}</td>,
            <td key={`n${d}`} className={`tt-total-note${cls}`}>
              din {hours(tot.dayCap)} h{tot.dayOver[d] && over}
            </td>,
          ]
        })}
      </tr>
      {Array.from({ length: ROWS }, (_, row) => (
        <tr key={row}>
          {row === 0 && (
            <th className="tt-name" scope="rowgroup" rowSpan={ROWS}>
              <div className="tt-name__inner">
                <span>{t.name}</span>
                <span>{t.contractHours} h</span>
                {t.specialty && <span>{t.specialty}</span>}
                <span>{t.room}</span>
              </div>
            </th>
          )}
          <th className="tt-time" scope="row">{sheetTime(DAY_START + row * STEP)}</th>
          {DAYS.map((d) => {
            const cell = columns[d].get(row)
            return cell && renderCell(cell, d)
          })}
        </tr>
      ))}
    </tbody>
  )
}
