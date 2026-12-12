import { DAY_NAMES, DAY_START, DAYS, STEP } from '../../model'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react'
import type { Day, Minutes, PlannerData, Proposal, ReasonCode, Session, Therapist, Week } from '../../model'
import { therapistTotals } from '../../engine/totals'
import type { StatusFocus } from '../results'
import { HoverCard } from './HoverCard'
import type { CardInfo } from './HoverCard'
import { dayColumn, hours, pinnedProblems, ROWS, sheetTime, shownWeek, slotLabel } from './layout'
import type { Cell } from './layout'

/** A request to scroll to a session's cell and flash it; `n` changes on every request so a repeat still fires. */
export interface RevealRequest {
  sessionId: string
  day: Day
  n: number
}

interface Props {
  data: PlannerData
  week: Week
  /** When set, the grid shows the proposal: moved sessions amber, with ghosts and uncovered markers at old slots. */
  proposal?: Proposal | null
  /** When set, free and red cells are clickable (paint mode) to toggle a 30-minute red block. */
  onSlotClick?: (therapistId: string, day: Day, start: Minutes) => void
  /** When set, this child's sessions (and their ghost or uncovered slots) get `.tt-session--highlight`. */
  highlightChildId?: string
  /** With a proposal: sessions of this status stay as they are and every other session is dimmed. */
  focus?: StatusFocus
  /** Scroll to this session's cell (switching the phone day if needed) and flash it. */
  reveal?: RevealRequest | null
}

type Hover = (info: CardInfo | null, el?: HTMLElement) => void
/** Hard rules each pinned session breaks, by session id. */
type Problems = Map<string, ReasonCode[]>

const canHover = () => typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The week as the coordinator's Excel sheet: one block of rows per therapist. */
export function Grid(props: Props) {
  const { data, week, proposal, onSlotClick, reveal } = props
  const problems = pinnedProblems(shownWeek(week, proposal), data)
  // Phones show one day at a time (CSS hides the other days' cells); it opens on today, or Monday at the weekend.
  const [shown, setShown] = useState<Day>(() => {
    const today = new Date().getDay()
    return (today >= 1 && today <= 5 ? today - 1 : 0) as Day
  })
  const [card, setCard] = useState<{ info: CardInfo; rect: DOMRect } | null>(null)
  const tableRef = useRef<HTMLTableElement>(null)

  const onHover: Hover = (info, el) => setCard(info && el && canHover() ? { info, rect: el.getBoundingClientRect() } : null)

  // A card describes a cell where it was; once the page or the grid scrolls it would point at the wrong one.
  useEffect(() => {
    if (!card) return
    const hide = () => setCard(null)
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, { capture: true })
      window.removeEventListener('resize', hide)
    }
  }, [card])

  // "Arată în orar": open the session's day (phones), then scroll its cell to the middle and flash it.
  useEffect(() => {
    if (!reveal) return
    setShown(reveal.day)
    const frame = requestAnimationFrame(() => {
      const el = tableRef.current?.querySelector<HTMLElement>(`[data-sid="${CSS.escape(reveal.sessionId)}"]`)
      if (!el) return
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
      // An attribute React does not manage, so a re-render does not cut the flash short.
      el.removeAttribute('data-flash')
      void el.offsetWidth // restart the animation when the same cell is asked for twice
      el.setAttribute('data-flash', '')
      window.setTimeout(() => el.removeAttribute('data-flash'), 2000)
    })
    return () => cancelAnimationFrame(frame)
  }, [reveal])

  return (
    <>
      <div className="tt-days" role="group" aria-label="Ziua afișată">
        {DAYS.map((d) => (
          <button key={d} className="btn" aria-pressed={d === shown} onClick={() => setShown(d)}>
            <span aria-hidden="true">{DAY_NAMES[d].slice(0, 2)}</span>
            <span className="sr-only">{DAY_NAMES[d]}</span>
          </button>
        ))}
      </div>
      <div className="tt-wrap" tabIndex={0}>
        <table
          ref={tableRef}
          className={onSlotClick ? 'tt tt--paint' : 'tt'}
          data-day={shown}
          onMouseLeave={() => setCard(null)}
        >
          <thead>
            <tr>
              <th className="tt-corner" scope="col">Terapeut</th>
              <th className="tt-time" scope="col">Ora</th>
              {DAYS.map((d) => [
                <th key={`h${d}`} className="tt-hours-head" scope="col" data-d={d}>
                  <span className="sr-only">Ore {DAY_NAMES[d].toLowerCase()}</span>
                </th>,
                <th key={`d${d}`} className="tt-day" scope="col" data-d={d}>{DAY_NAMES[d]}</th>,
              ])}
            </tr>
          </thead>
          {data.therapists.map((t) => (
            <TherapistBlock key={t.id} therapist={t} onHover={onHover} problems={problems} {...props} />
          ))}
        </table>
      </div>
      {card && <HoverCard info={card.info} rect={card.rect} />}
    </>
  )
}

function TherapistBlock({
  therapist: t,
  data,
  week,
  proposal,
  onSlotClick,
  highlightChildId,
  focus,
  onHover,
  problems,
}: { therapist: Therapist; onHover: Hover; problems: Problems } & Props) {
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
  const therapistOf = (id: string) => data.therapists.find((x) => x.id === id)
  // "Marți 9.00-11.00 (Ș.)": a full slot, for the hover card.
  const where = (slot: Session) =>
    `${DAY_NAMES[slot.day]} ${sheetTime(slot.start)}-${sheetTime(slot.end)} (${therapistOf(slot.therapistId)?.name ?? slot.therapistId})`
  // Changed items in proposal order, so the reveal animation can stagger them (a ghost goes with its session).
  const order = new Map((proposal ?? []).filter((i) => i.status !== 'kept').map((i, k) => [i.session.id, k]))

  const cardFor = (s: Session, status: CardInfo['status'], extra: [string, string][] = [], reasons?: ReasonCode[]): CardInfo => {
    const th = therapistOf(s.therapistId)
    return {
      title: text(s),
      day: DAY_NAMES[s.day],
      status,
      rows: [
        [s.childIds.length > 1 ? 'Copii' : 'Copil', initials(s.childIds)],
        ['Terapeut', [th?.name ?? s.therapistId, th?.room].filter(Boolean).join(' · ')],
        ['Durata', `${hours(s.end - s.start)} h`],
        ...extra,
        ...(s.note ? [['Notă', s.note] as [string, string]] : []),
      ],
      reasons,
    }
  }

  // Dimming (status focus), the staggered entrance of changed cells, and the hover card.
  const statusProps = (status: CardInfo['status'], s: Session, info: CardInfo) => {
    // A pinned session is a kept one as far as the status focus goes.
    const matches = status === 'ghost' ? 'moved' : status === 'pinned' ? 'kept' : status
    const dim = focus && status && matches !== focus ? ' tt-session--dim' : ''
    const i = status && status !== 'kept' ? order.get(s.id) : undefined
    return {
      extra: dim + (i !== undefined ? ' tt-session--enter' : ''),
      style: i !== undefined ? ({ '--i': Math.min(i, 12) } as CSSProperties) : undefined,
      onMouseEnter: (e: MouseEvent<HTMLElement>) => onHover(info, e.currentTarget),
      onMouseLeave: () => onHover(null),
    }
  }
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
        const status = s.pinned ? 'pinned' : proposal ? (cell.from ? 'moved' : 'kept') : undefined
        const broken = problems.get(s.id)
        const sp = statusProps(status, s, cardFor(s, status, cell.from ? [['Mutată din', where(cell.from)]] : [], broken))
        const kind = from ? ' tt-session--moved' : s.pinned ? ' tt-session--pinned' : ''
        session = (
          <td
            key={key('s')}
            data-d={day}
            data-sid={s.id}
            className={'tt-session' + kind + lit(s) + sp.extra}
            style={sp.style}
            rowSpan={span}
            onMouseEnter={sp.onMouseEnter}
            onMouseLeave={sp.onMouseLeave}
          >
            {text(s)}
            {s.pinned && <span className="sr-only">, fixată</span>}
            {broken && (
              <>
                <span className="tt-session__warn" aria-hidden="true">!</span>
                <span className="sr-only">, încalcă reguli</span>
              </>
            )}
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
        const sp = statusProps('ghost', cell.session, cardFor(cell.session, 'ghost', [['Mutată în', where(cell.to)]]))
        session = (
          <td
            key={key('s')}
            data-d={day}
            className={`tt-session tt-session--ghost${lit(cell.session)}${sp.extra}`}
            style={sp.style}
            rowSpan={span}
            onMouseEnter={sp.onMouseEnter}
            onMouseLeave={sp.onMouseLeave}
          >
            {text(cell.session)}
            <span className="tt-session__from">{to}</span>
          </td>
        )
        break
      }
      case 'uncovered': {
        const sp = statusProps('uncovered', cell.session, cardFor(cell.session, 'uncovered', [], cell.reasons))
        session = (
          <td
            key={key('s')}
            data-d={day}
            data-sid={cell.session.id}
            className={`tt-session tt-session--uncovered${lit(cell.session)}${sp.extra}`}
            style={sp.style}
            rowSpan={span}
            onMouseEnter={sp.onMouseEnter}
            onMouseLeave={sp.onMouseLeave}
          >
            {text(cell.session)}
            <span className="sr-only">, neacoperită</span>
          </td>
        )
        break
      }
      case 'roșu':
        session = (
          <td key={key('s')} data-d={day} className="tt-session tt-session--blocked" rowSpan={span} {...paint(day, cell.row)}>
            <span className="sr-only">blocat</span>
          </td>
        )
        break
      case 'pauză':
        session = <td key={key('s')} data-d={day} className="tt-session tt-session--pause" rowSpan={span}>pauză</td>
        break
      case 'absent':
        session = <td key={key('s')} data-d={day} className="tt-session tt-session--absent" rowSpan={span}>Absent</td>
        break
      default:
        session = (
          <td key={key('s')} data-d={day} className="tt-session" {...paint(day, cell.row)}>
            {onSlotClick && <span className="sr-only">liber</span>}
          </td>
        )
    }
    return [
      <td key={key('h')} data-d={day} className="tt-hours" rowSpan={span}>{hoursText}</td>,
      session,
    ]
  }

  return (
    <tbody className="tt-block">
      {/* Phones only: the name column is gone, so the therapist heads their block. It spans time, hours and the shown day. */}
      <tr className="tt-head">
        <th colSpan={3} scope="rowgroup">
          <div className="tt-head__inner">
            <span className="tt-head__name">{t.name}</span>
            <span>{[`${t.contractHours} h`, t.specialty, t.room].filter(Boolean).join(' · ')}</span>
            <span className={tot.weekOver ? 'tt-head__week tt-total--over' : 'tt-head__week'}>
              {hours(tot.week)} / {hours(tot.weekCap)} h pe săptămână
              {tot.weekOver && <span className="sr-only">{over}</span>}
            </span>
          </div>
        </th>
      </tr>
      <tr className="tt-totals">
        <th className={tot.weekOver ? 'tt-week tt-total--over' : 'tt-week'} scope="row">
          {hours(tot.week)} / {hours(tot.weekCap)}
          {tot.weekOver && <span className="sr-only">{over}</span>}
        </th>
        <td className="tt-time" />
        {DAYS.map((d) => {
          const cls = tot.dayOver[d] ? ' tt-total--over' : ''
          return [
            <td key={`t${d}`} data-d={d} className={`tt-total${cls}`}>{hours(tot.days[d])}</td>,
            <td key={`n${d}`} data-d={d} className={`tt-total-note${cls}`}>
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
