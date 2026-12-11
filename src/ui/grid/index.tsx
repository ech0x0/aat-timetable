import { DAY_NAMES, DAY_START, DAYS, STEP } from '../../model'
import type { PlannerData, Therapist, Week } from '../../model'
import { therapistTotals } from '../../engine/totals'
import { dayColumn, hours, ROWS, sheetTime } from './layout'
import type { Cell } from './layout'

interface Props {
  data: PlannerData
  week: Week
}

/** The base week as the coordinator's Excel sheet: one block of rows per therapist. */
export function Grid({ data, week }: Props) {
  return (
    <div className="tt-wrap" tabIndex={0}>
      <table className="tt">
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
          <TherapistBlock key={t.id} therapist={t} data={data} week={week} />
        ))}
      </table>
    </div>
  )
}

function TherapistBlock({ therapist: t, data, week }: { therapist: Therapist } & Props) {
  const tot = therapistTotals(week, t)
  const over = ', peste limită'
  // For each day, the cell that starts at each row (rows under a rowspan have none).
  const columns = DAYS.map((d) => new Map(dayColumn(t.id, d, week, data).map((c) => [c.row, c])))
  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')

  const renderCell = (cell: Cell, day: number) => {
    const span = cell.span > 1 ? cell.span : undefined
    const key = (k: string) => `${k}${day}`
    let hoursText = ''
    let session
    switch (cell.kind) {
      case 'session': {
        const s = cell.session
        hoursText = hours(s.end - s.start)
        session = (
          <td key={key('s')} className="tt-session" rowSpan={span} title={s.note}>
            {sheetTime(s.start)}-{sheetTime(s.end)} {initials(s.childIds)}
          </td>
        )
        break
      }
      case 'roșu':
        session = (
          <td key={key('s')} className="tt-session tt-session--blocked" rowSpan={span}>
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
        session = <td key={key('s')} className="tt-session" />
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
