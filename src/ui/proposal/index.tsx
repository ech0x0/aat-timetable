import { DAY_NAMES } from '../../model'
import type { Day, Minutes, PlannerData, Proposal, ReasonCode, Session, Week } from '../../model'
import { validate } from '../../engine'
import { isHard } from '../../engine/validate'
import { approve, useAppState } from '../../state'
import { Grid } from '../grid'
import type { GridEdit, RevealRequest } from '../grid'
import { sheetTime } from '../grid/layout'
import { REASONS, REASON_TAGS } from '../reasons'
import { Toolbar } from '../toolbar'
import { Editors } from '../editors'
import { EmptyState } from '../empty'
import { ChildFilter } from '../filter'
import { Legend } from '../legend'
import { ResultsBar } from '../results'
import type { StatusFocus } from '../results'
import { Toasts, useToasts } from '../toast'
import type { ShowToast } from '../toast'
import { confetti } from '../confetti'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ImportResult } from '../../excel'
import type { DemoName } from '../../state'

const DEMO_NAMES: Record<DemoName, string> = { mic: 'Demo mic (3 terapeuți, 10 copii)', mare: 'Demo mare (6 terapeuți, 20 copii)' }

const scrollTopSmooth = () =>
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

/** How long "Se generează…" shows, so the click visibly does something even though generating is instant. */
const GENERATE_BEAT_MS = 450

/** App root: toolbar, the panel of unplaced sessions and warnings, and the grid (base week or proposal). */
export function Planner() {
  const app = useAppState()
  const { data, week, proposal } = app.state
  const [tab, setTab] = useState<'orar' | 'date'>('orar')
  const [childId, setChildId] = useState('')
  const [focus, setFocus] = useState<StatusFocus>(null)
  const [reveal, setReveal] = useState<RevealRequest | null>(null)
  const [generating, setGenerating] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const { toasts, show, dismiss } = useToasts()

  // Set by generate(), so the effect below reacts to a fresh proposal only, not one restored by undo or reload.
  const fresh = useRef(false)
  useEffect(() => {
    if (!proposal || !fresh.current) return
    fresh.current = false
    if (tab === 'orar') scrollTopSmooth() // the results bar is at the top
    // Celebrate a successful re-plan: something had to move and everything found a place.
    if (proposal.some((i) => i.status === 'moved') && !proposal.some((i) => i.status === 'uncovered')) confetti()
  }, [proposal, tab])

  function generate() {
    if (generating) return
    setGenerating(true)
    setFocus(null)
    timer.current = window.setTimeout(() => {
      fresh.current = true
      app.generate()
      setGenerating(false)
    }, GENERATE_BEAT_MS)
  }

  // A toast after each action that replaces data, with "Anulează" to take it back.
  const withUndo = (notify: ShowToast, text: string, extra: { label: string; run: () => void }[] = []) =>
    notify({
      text,
      actions: [
        ...extra,
        {
          label: 'Anulează',
          run: () => {
            if (!app.undo()) notify({ tone: 'error', text: 'Nu se mai poate anula: orarul s-a schimbat între timp.' })
          },
        },
      ],
    })

  // "Marți 9.00-10.00 D.B. (A.A.)": a session as named in a toast.
  const slot = (s: Pick<Session, 'day' | 'start' | 'end' | 'therapistId' | 'childIds'>) => {
    const kids = s.childIds.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
    const name = data.therapists.find((t) => t.id === s.therapistId)?.name ?? s.therapistId
    return `${DAY_NAMES[s.day]} ${sheetTime(s.start)}-${sheetTime(s.end)} ${kids} (${name})`
  }
  // Grid edits, only on the base week: with a proposal open the grid is read-only.
  const edit: GridEdit | undefined = proposal
    ? undefined
    : {
        addSession: (n) => {
          app.addSession(n)
          withUndo(show, `Ședință adăugată și fixată: ${slot(n)}.`)
        },
        removeSession: (s) => {
          app.removeSession(s.id)
          withUndo(show, `Ședință eliminată: ${slot(s)}.`)
        },
        unpin: (s) => {
          app.unpin(s.id)
          withUndo(show, `Ședință eliberată: ${slot(s)}. Generează o poate muta.`)
        },
        setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean) => {
          app.setBlocked(therapistId, day, start, end, blocked)
          const name = data.therapists.find((t) => t.id === therapistId)?.name ?? therapistId
          const when = `${name}, ${DAY_NAMES[day].toLowerCase()} ${sheetTime(start)}-${sheetTime(end)}`
          withUndo(show, blocked ? `Interval blocat: ${when}.` : `Interval deblocat: ${when}.`)
        },
      }

  const toggleAbsent = (therapistId: string, day: Day) => {
    const name = data.therapists.find((t) => t.id === therapistId)?.name ?? therapistId
    const wasAbsent = data.blocks.some((b) => b.therapistId === therapistId && b.day === day && b.kind === 'absent')
    app.toggleAbsent(therapistId, day)
    const when = `${name}, ${DAY_NAMES[day].toLowerCase()}`
    if (wasAbsent) withUndo(show, `Absență anulată: ${when}.`)
    else {
      const released = week.sessions.some((s) => s.pinned && s.therapistId === therapistId && s.day === day)
      const note = released ? ' Ședințele fixate din acea zi au fost eliberate.' : ''
      withUndo(show, `Absență marcată: ${when}.${note}`, [{ label: 'Generează', run: generate }])
    }
  }

  return (
    <>
      <Toolbar
        data={data}
        hasProposal={!!proposal}
        generating={generating}
        exportWeek={approve(app.state).week}
        onImport={(result: ImportResult) => {
          app.importResult(result)
          withUndo(show, `Import reușit: ${result.data.therapists.length} terapeuți, ${result.data.children.length} copii.`)
        }}
        onResetDemo={(which: DemoName) => {
          app.resetDemo(which)
          setChildId('')
          withUndo(show, `S-a încărcat ${DEMO_NAMES[which]}.`)
        }}
        onToggleAbsent={toggleAbsent}
        onGenerate={generate}
        onApprove={() => {
          app.approve()
          withUndo(show, 'Propunerea a devenit noua săptămână de bază.')
        }}
        onDiscard={() => {
          app.discard()
          withUndo(show, 'Ai renunțat la propunere.')
        }}
        onNotify={show}
      />
      <nav className="tabs" aria-label="Secțiuni">
        {/* The grid remounts on its tab, so an old "Arată în orar" request must not scroll it again. */}
        <button className="btn" aria-pressed={tab === 'orar'} onClick={() => { setReveal(null); setTab('orar') }}>Orar</button>
        <button className="btn" aria-pressed={tab === 'date'} onClick={() => { setReveal(null); setTab('date') }}>
          <span>Date<span className="tabs__long">: terapeuți, copii, compatibilități, grupuri</span></span>
        </button>
      </nav>
      {/* keyed by tab, so switching tabs replays the page's short fade-in */}
      <main className="page" key={tab}>
        {tab === 'date' ? <Editors data={data} week={week} onChange={app.editData} /> : <>
        <ImportWarnings warnings={app.state.importWarnings} onDismiss={app.dismissImportWarnings} />
        {proposal && <ResultsBar proposal={proposal} focus={focus} onFocus={setFocus} />}
        <ProposalPanel
          data={data}
          week={week}
          proposal={proposal}
          unplacedReasons={app.state.unplacedReasons}
          onReveal={(s: Session) => setReveal((r) => ({ sessionId: s.id, day: s.day, n: (r?.n ?? 0) + 1 }))}
        />
        <EmptyState data={data} week={week} />
        <ChildFilter data={data} week={week} proposal={proposal} childId={childId} onSelect={setChildId} />
        <Legend hasProposal={!!proposal} />
        <Grid
          data={data}
          week={week}
          proposal={proposal}
          edit={edit}
          highlightChildId={childId || undefined}
          focus={proposal ? focus : null}
          reveal={reveal}
        />
        </>}
      </main>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </>
  )
}

/** Messages from the last Excel import (or about unreadable stored data), until dismissed. */
function ImportWarnings({ warnings, onDismiss }: { warnings: string[]; onDismiss: () => void }) {
  if (!warnings.length) return null
  return (
    <aside className="uncovered uncovered--empty import-warnings" aria-labelledby="import-warnings">
      <h2 className="uncovered__title" id="import-warnings">Avertismente ({warnings.length})</h2>
      <ul className="uncovered__warnings">
        {warnings.map((w, i) => (
          <li key={i} className="uncovered__warning">{w}</li>
        ))}
      </ul>
      <button className="btn" onClick={onDismiss}>Închide</button>
    </aside>
  )
}

interface PanelProps {
  data: PlannerData
  week: Week
  proposal: Proposal | null
  unplacedReasons: Record<string, ReasonCode[]>
  /** "Arată în orar": scroll the grid to this uncovered session's old slot. Only for an open proposal. */
  onReveal?: (session: Session) => void
}

/**
 * Red panel of sessions that are not placed: the open proposal's uncovered items, or, with no
 * proposal, the base week's unplaced sessions with their last reasons. Each reason is a short tag
 * plus the full sentence. Child gaps are soft, so they sit apart in a closed "Avertismente" section.
 */
export function ProposalPanel({ data, week, proposal, unplacedReasons, onReveal }: PanelProps) {
  const missing = proposal
    ? proposal.filter((i) => i.status === 'uncovered').map(({ session, reasons }) => ({ session, reasons }))
    : (week.unplaced ?? []).map((session) => ({
        session,
        // Ids come from imported files: an id like "constructor" must not reach Object.prototype.
        reasons: Object.hasOwn(unplacedReasons, session.id) ? unplacedReasons[session.id] : [],
      }))
  const shown: Week = proposal ? { sessions: proposal.filter((i) => i.status !== 'uncovered').map((i) => i.session) } : week
  const warnings = validate(shown, data).filter((v) => !isHard(v.code))
  if (!proposal && !missing.length && !warnings.length) return null

  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const therapist = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id
  const label = proposal ? 'Neacoperite' : 'Neplasate'

  return (
    <>
      {missing.length > 0 ? (
        <aside className="uncovered" aria-labelledby="neacoperite">
          <h2 className="uncovered__title" id="neacoperite">{label} ({missing.length})</h2>
          <ul className="uncovered__list">
            {missing.map(({ session: s, reasons }, i) => (
              <li key={s.id} className="uncovered__item" style={{ '--i': Math.min(i, 12) } as CSSProperties}>
                <div className="uncovered__head">
                  <div className="uncovered__session">
                    {DAY_NAMES[s.day]} {sheetTime(s.start)}-{sheetTime(s.end)} {initials(s.childIds)} ({therapist(s.therapistId)})
                  </div>
                  {proposal && onReveal && (
                    <button className="btn uncovered__show" onClick={() => onReveal(s)}>
                      Arată în orar<span className="sr-only">: {DAY_NAMES[s.day]} {sheetTime(s.start)} {initials(s.childIds)}</span>
                    </button>
                  )}
                </div>
                <ul className="uncovered__reasons">
                  {reasons.map((r) => (
                    <li key={r} className={isHard(r) ? undefined : 'uncovered__warning'}>
                      <span className={isHard(r) ? 'chip' : 'chip chip--warn'}>{REASON_TAGS[r]}</span> {REASONS[r]}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </aside>
      ) : (
        proposal && (
          <aside className="uncovered uncovered--ok" aria-labelledby="neacoperite">
            <h2 className="uncovered__title" id="neacoperite">Toate ședințele au fost plasate.</h2>
          </aside>
        )
      )}
      {warnings.length > 0 && (
        <details className="warnings">
          <summary className="warnings__summary">
            Avertismente ({warnings.length})
            <span className="warnings__note">nu blochează orarul</span>
          </summary>
          <ul className="uncovered__warnings">
            {warnings.map((v, i) => (
              <li key={i} className="uncovered__warning">
                <span className="chip chip--warn">{REASON_TAGS[v.code]}</span>{' '}
                {v.day !== undefined && DAY_NAMES[v.day]} {initials(v.childId ? [v.childId] : [])}: {REASONS[v.code]}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
