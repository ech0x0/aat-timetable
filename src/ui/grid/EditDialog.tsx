import { useEffect, useRef, useState } from 'react'
import { DAY_NAMES, STEP } from '../../model'
import type { Day, Minutes, PlannerData, ReasonCode, Session, Week } from '../../model'
import { context, hardCodes } from '../../engine/validate'
import { REASONS, REASON_TAGS } from '../reasons'
import { pinnedProblems, sheetTime } from './layout'
import type { GridEdit } from '.'

/** What the dialog edits: slots picked in one therapist's day (up to `maxEnd`), or one session. */
export type EditTarget =
  | { kind: 'slots'; therapistId: string; day: Day; start: Minutes; end: Minutes; maxEnd: Minutes }
  | { kind: 'session'; session: Session }

interface Props {
  data: PlannerData
  week: Week
  target: EditTarget
  edit: GridEdit
  onClose: () => void
}

/**
 * The grid's edit dialog. For slots: put a child there (pinned), with a warning listing the broken
 * rules before it is added anyway, block / unblock the range, or mark / clear a fixed pause. For a session: remove it, or
 * release its pin.
 */
export function EditDialog({ data, week, target, edit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const close = () => ref.current?.close()
  const therapist = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id

  return (
    <dialog ref={ref} className="import-dialog edit-dialog" aria-labelledby="edit-title" onClose={onClose}>
      {target.kind === 'slots' ? (
        <SlotsView data={data} week={week} target={target} edit={edit} close={close} therapist={therapist} />
      ) : (
        <SessionView data={data} week={week} session={target.session} edit={edit} close={close} therapist={therapist} />
      )}
    </dialog>
  )
}

interface ViewProps {
  data: PlannerData
  edit: GridEdit
  close: () => void
  therapist: (id: string) => string
}

function SlotsView({ data, week, target, edit, close, therapist }: ViewProps & { week: Week; target: Extract<EditTarget, { kind: 'slots' }> }) {
  const { therapistId, day, start, maxEnd } = target
  const [childId, setChildId] = useState('')
  const [end, setEnd] = useState(target.end)
  const [broken, setBroken] = useState<ReasonCode[] | null>(null)
  // The clicked "Adaugă ședința" leaves with the form, so focus goes to the safe choice explicitly.
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (broken) cancel.current?.focus()
  }, [broken])

  const compatible = (id: string) => data.compat.some((p) => p.childId === id && p.therapistId === therapistId)
  // Compatible children first, each group in data order.
  const children = [...data.children].sort((a, b) => Number(compatible(b.id)) - Number(compatible(a.id)))
  const ends = Array.from({ length: (maxEnd - start) / STEP }, (_, i) => start + (i + 1) * STEP)
  const has = (kind: 'roșu' | 'pauză') =>
    data.blocks.some((b) => b.therapistId === therapistId && b.day === day && b.kind === kind && b.start < end && start < b.end)
  const hasRed = has('roșu')
  const hasPause = has('pauză')
  const session = { therapistId, day, start, end, childIds: [childId] }

  const add = () => {
    edit.addSession(session)
    close()
  }
  const tryAdd = () => {
    const codes = hardCodes({ ...session, id: '' }, week.sessions, context(data))
    if (codes.length) setBroken(codes)
    else add()
  }

  if (broken) {
    return (
      <>
        <h2 id="edit-title">Ședința încalcă reguli</h2>
        <p>Ședința se poate adăuga, dar încalcă:</p>
        <ul className="edit-dialog__reasons">
          {broken.map((c) => (
            <li key={c}>
              <span className="chip">{REASON_TAGS[c]}</span> {REASONS[c]}
            </li>
          ))}
        </ul>
        <div className="import-dialog__actions">
          <button ref={cancel} className="btn" onClick={() => setBroken(null)}>Anulează</button>
          <button className="btn btn--primary" onClick={add}>Continuă</button>
        </div>
      </>
    )
  }

  return (
    <>
      <h2 id="edit-title">{therapist(therapistId)}, {DAY_NAMES[day]} {sheetTime(start)}</h2>
      <label>
        Copil{' '}
        <select value={childId} onChange={(e) => setChildId(e.target.value)}>
          <option value="">— alegeți un copil —</option>
          {children.map((c) => (
            <option key={c.id} value={c.id}>{c.initials}</option>
          ))}
        </select>
      </label>
      <label>
        Până la{' '}
        <select value={end} onChange={(e) => setEnd(Number(e.target.value))}>
          {ends.map((m) => (
            <option key={m} value={m}>{sheetTime(m)}</option>
          ))}
        </select>
      </label>
      <div className="import-dialog__actions">
        <button className="btn" onClick={close}>Închide</button>
        <button
          className="btn"
          onClick={() => {
            edit.setBlocked(therapistId, day, start, end, !hasRed)
            close()
          }}
        >
          {hasRed ? 'Deblochează' : 'Marchează blocat'}
        </button>
        <button
          className="btn"
          onClick={() => {
            edit.setBlocked(therapistId, day, start, end, !hasPause, 'pauză')
            close()
          }}
        >
          {hasPause ? 'Șterge pauza' : 'Marchează pauză'}
        </button>
        <button className="btn btn--primary" disabled={!childId} onClick={tryAdd}>Adaugă ședința</button>
      </div>
    </>
  )
}

function SessionView({ data, week, session: s, edit, close, therapist }: ViewProps & { week: Week; session: Session }) {
  // The rules behind a pinned cell's "!", here too because phones have no hover card.
  const broken = pinnedProblems(week, data).get(s.id) ?? []
  const initials = s.childIds.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  return (
    <>
      <h2 id="edit-title">{sheetTime(s.start)}-{sheetTime(s.end)} {initials}</h2>
      <p>
        {DAY_NAMES[s.day]}, {therapist(s.therapistId)}
        {s.pinned && ' · fixată manual'}
      </p>
      {broken.length > 0 && (
        <>
          <p>Încalcă:</p>
          <ul className="edit-dialog__reasons">
            {broken.map((c) => (
              <li key={c}>
                <span className="chip">{REASON_TAGS[c]}</span> {REASONS[c]}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="import-dialog__actions">
        <button className="btn" onClick={close}>Închide</button>
        {s.pinned && (
          <button
            className="btn"
            onClick={() => {
              edit.unpin(s)
              close()
            }}
          >
            Eliberează
          </button>
        )}
        <button
          className="btn btn--danger"
          onClick={() => {
            edit.removeSession(s)
            close()
          }}
        >
          Elimină ședința
        </button>
      </div>
    </>
  )
}
