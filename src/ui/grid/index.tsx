import { DAY_NAMES, DAY_START, DAYS, STEP } from '../../model'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import type { Day, Minutes, PlannerData, Proposal, ReasonCode, Session, Therapist, Week } from '../../model'
import { therapistTotals } from '../../engine/totals'
import type { StatusFocus } from '../results'
import { HoverCard } from './HoverCard'
import type { CardInfo } from './HoverCard'
import { dayColumn, extendSelection, freeRun, hours, pinnedProblems, ROWS, sheetTime, shownWeek, slotLabel, splitRed } from './layout'
import { EditDialog } from './EditDialog'
import type { EditTarget } from './EditDialog'
import type { NewSession } from '../../state'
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
  /** When set, the grid is editable: select free or red slots to add a session or (un)block them; click a session to remove or release it. */
  edit?: GridEdit
  /** When set, this child's sessions (and their ghost or uncovered slots) get `.tt-session--highlight`. */
  highlightChildId?: string
  /** With a proposal: sessions of this status stay as they are and every other session is dimmed. */
  focus?: StatusFocus
  /** Scroll to this session's cell (switching the phone day if needed) and flash it. */
  reveal?: RevealRequest | null
}

/** The grid's edits; the Planner applies them and answers with a toast. */
export interface GridEdit {
  addSession: (s: NewSession) => void
  removeSession: (s: Session) => void
  unpin: (s: Session) => void
  /** Sets or clears red time (`roșu`) or a fixed pause (`pauză`) over the range. */
  setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind?: 'roșu' | 'pauză') => void
}

/** A selection being dragged: rows `from..to` of one therapist's day, inside the free run it started in. */
interface Selection {
  therapistId: string
  day: Day
  anchor: number
  run: { first: number; last: number }
  from: number
  to: number
}

/** What a therapist's block needs to take part in editing. */
interface Editing {
  selection: Selection | null
  /** Pointer pressed on free row `row`; `cells` are that column's cells (after splitRed). */
  press: (e: PointerEvent, therapistId: string, day: Day, row: number, cells: Cell[]) => void
  /** Pointer moved onto row `row` of a therapist's day. */
  enter: (e: PointerEvent, therapistId: string, day: Day, row: number) => void
  open: (target: EditTarget) => void
  /** Opens the dialog for the free run around `row` starting at `row` (keyboard). */
  openRow: (therapistId: string, day: Day, row: number, cells: Cell[]) => void
}

type Hover = (info: CardInfo | null, el?: HTMLElement) => void
/** Hard rules each pinned session breaks, by session id. */
type Problems = Map<string, ReasonCode[]>

const canHover = () => typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The week as the coordinator's Excel sheet: one block of rows per therapist. */
export function Grid(props: Props) {
  const { data, week, proposal, edit, reveal, highlightChildId } = props
  // The child picked in the filter, when absent that day: their day heading says so.
  const picked = data.children.find((c) => c.id === highlightChildId)
  const childOff = (d: Day) => !!picked && !!data.childAbsences?.some((a) => a.childId === picked.id && a.day === d)
  const problems = pinnedProblems(shownWeek(week, proposal), data)
  const [target, setTarget] = useState<EditTarget | null>(null)
  // The selection lives in a ref too, so the window's pointerup listener reads the latest one.
  const [selection, setSelectionState] = useState<Selection | null>(null)
  const selectionRef = useRef<Selection | null>(null)
  const setSelection = (s: Selection | null) => {
    selectionRef.current = s
    setSelectionState(s)
  }
  const slotsTarget = (s: Selection): EditTarget => ({
    kind: 'slots',
    therapistId: s.therapistId,
    day: s.day,
    start: DAY_START + s.from * STEP,
    end: DAY_START + (s.to + 1) * STEP,
    maxEnd: DAY_START + (s.run.last + 1) * STEP,
  })
  const editing: Editing | undefined = edit && {
    selection,
    press: (e, therapistId, day, row, cells) => {
      const run = freeRun(cells, row)
      if (e.button !== 0 || !run) return
      setSelection({ therapistId, day, anchor: row, run, from: row, to: row })
      // Ends on release; a cancel (the browser taking over, e.g. a touch swipe that scrolls) or the
      // window losing focus mid-drag (no pointerup will come) drops it without a dialog.
      const kinds = ['pointerup', 'pointercancel', 'blur'] as const
      const end = (ev: Event) => {
        kinds.forEach((k) => window.removeEventListener(k, end))
        const s = selectionRef.current
        setSelection(null)
        if (s && ev.type === 'pointerup') setTarget(slotsTarget(s))
      }
      kinds.forEach((k) => window.addEventListener(k, end))
    },
    enter: (e, therapistId, day, row) => {
      const s = selectionRef.current
      // Touch never extends, so a swipe still scrolls the page.
      if (!s || e.pointerType === 'touch' || s.therapistId !== therapistId || s.day !== day) return
      setSelection({ ...s, ...extendSelection(s.run, s.anchor, row) })
    },
    open: setTarget,
    openRow: (therapistId, day, row, cells) => {
      const run = freeRun(cells, row)
      if (run) setTarget(slotsTarget({ therapistId, day, anchor: row, run, from: row, to: row }))
    },
  }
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
          className={edit ? 'tt tt--paint' : 'tt'}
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
                <th key={`d${d}`} className={childOff(d) ? 'tt-day tt-day--child-absent' : 'tt-day'} scope="col" data-d={d}>
                  {DAY_NAMES[d]}
                  {childOff(d) && <span className="tt-day__absent"> · {picked!.initials} absent</span>}
                </th>,
              ])}
            </tr>
          </thead>
          {data.therapists.map((t) => (
            <TherapistBlock key={t.id} therapist={t} onHover={onHover} problems={problems} editing={editing} {...props} />
          ))}
        </table>
      </div>
      {card && <HoverCard info={card.info} rect={card.rect} />}
      {edit && target && <EditDialog data={data} week={week} target={target} edit={edit} onClose={() => setTarget(null)} />}
    </>
  )
}

function TherapistBlock({
  therapist: t,
  data,
  week,
  proposal,
  highlightChildId,
  focus,
  onHover,
  problems,
  editing,
}: { therapist: Therapist; onHover: Hover; problems: Problems; editing?: Editing } & Props) {
  const tot = therapistTotals(shownWeek(week, proposal), t)
  const over = ', peste limită'
  // For each day, its cells and the cell that starts at each row (rows under a rowspan have none).
  // While editing, each red row is its own cell, so a selection can start and end on any of them.
  const cellLists = DAYS.map((d) => {
    const cells = dayColumn(t.id, d, week, data, proposal)
    return editing ? splitRed(cells) : cells
  })
  const columns = cellLists.map((cells) => new Map(cells.map((c) => [c.row, c])))
  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const lit = (s: Session) => (highlightChildId && s.childIds.includes(highlightChildId) ? ' tt-session--highlight' : '')
  // Children of the session marked absent on its day (this week): Generează moves their part elsewhere.
  const absentKids = (s: Session) => s.childIds.filter((id) => data.childAbsences?.some((a) => a.childId === id && a.day === s.day))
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
        ...(absentKids(s).length ? [['Absent în această zi', initials(absentKids(s))] as [string, string]] : []),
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
  // Enter or Space acts like a click, for cells that are buttons while editing.
  // Free and red cells: press and drag to select (on the cell, so the gesture spans cells).
  const paint = (day: Day, row: number) => {
    if (!editing) return {}
    const sel = editing.selection
    const selected = sel && sel.therapistId === t.id && sel.day === day && row >= sel.from && row <= sel.to
    return {
      'data-selected': selected || undefined,
      onPointerDown: (e: PointerEvent) => editing.press(e, t.id, day, row, cellLists[day]),
      onPointerEnter: (e: PointerEvent) => editing.enter(e, t.id, day, row),
    }
  }
  // While editing, every free, red and session cell holds a button covering it, so it is announced and
  // reached as a button while the cell stays a table cell. Pointer clicks on free and red cells are the
  // drag gesture's; the button's own click (detail 0) is the keyboard's Enter or Space.
  const cellButton = (label: string, open: (keyboard: boolean) => void) =>
    editing && (
      <button type="button" className="tt-cell-btn" aria-haspopup="dialog" onClick={(e: MouseEvent) => open(e.detail === 0)}>
        <span className="sr-only">{label}</span>
      </button>
    )
  const slotButton = (day: Day, row: number, word: string) =>
    cellButton(`${word}, ${DAY_NAMES[day].toLowerCase()} ${sheetTime(DAY_START + row * STEP)}`, (keyboard) => {
      if (keyboard) editing?.openRow(t.id, day, row, cellLists[day])
    })
  const sessionButton = (s: Session) => cellButton('Modifică ședința', () => editing?.open({ kind: 'session', session: s }))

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
        const sp = statusProps(status, s, cardFor(s, status, cell.from ? [['Mutată din', where(cell.from)]] : [], broken ?? cell.reasons))
        const kind = (from ? ' tt-session--moved' : s.pinned ? ' tt-session--pinned' : '') + (absentKids(s).length ? ' tt-session--child-absent' : '')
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
            {absentKids(s).length > 0 && <span className="sr-only">, copil absent în această zi</span>}
            {sessionButton(s)}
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
            <span className="sr-only">, neplasată</span>
          </td>
        )
        break
      }
      case 'roșu':
        session = (
          <td key={key('s')} data-d={day} className="tt-session tt-session--blocked" rowSpan={span} {...paint(day, cell.row)}>
            {slotButton(day, cell.row, 'Blocat') || <span className="sr-only">blocat</span>}
          </td>
        )
        break
      case 'pauză':
        session = (
          <td key={key('s')} data-d={day} className="tt-session tt-session--pause" rowSpan={span} {...paint(day, cell.row)}>
            {!cell.cont && 'pauză'}
            {slotButton(day, cell.row, 'Pauză')}
          </td>
        )
        break
      case 'absent':
        session = <td key={key('s')} data-d={day} className="tt-session tt-session--absent" rowSpan={span}>Absent</td>
        break
      default:
        session = (
          <td key={key('s')} data-d={day} className="tt-session" {...paint(day, cell.row)}>
            {slotButton(day, cell.row, 'Liber')}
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
