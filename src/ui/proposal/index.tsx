import { DAY_NAMES, placedSessions } from '../../model'
import type { Day, Minutes, PlannerData, Proposal, ReasonCode, Session, Violation, Week } from '../../model'
import { explainUncovered, gapFixes, validate } from '../../engine'
import type { GapFix } from '../../engine'
import { childMinutes, isHard } from '../../engine/validate'
import { absentIn, approve, effectiveProposal, focus as weekOf, involves, proposalChanges, useAppState, weekDiff } from '../../state'
import type { AppState, ProposalKind, SyncStatus, View, Who } from '../../state'
import type { UndoRecord } from '../../state'
import { Grid } from '../grid'
import type { GridEdit, RevealRequest } from '../grid'
import { hours, sheetTime } from '../grid/layout'
import { REASONS, REASON_TAGS } from '../reasons'
import { changeMessages } from './messages'
import type { Message } from './messages'
import { whyNot } from './whyNot'
import { gapFixText } from './gapFix'
import { ChildApproval } from './approval'
import { count } from '../editors/edits'
import { Toolbar } from '../toolbar'
import { Editors } from '../editors'
import { EmptyState } from '../empty'
import { ChildFilter } from '../filter'
import { Legend } from '../legend'
import { ResultsBar } from '../results'
import type { StatusFocus } from '../results'
import { Toasts, useToasts } from '../toast'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ImportResult } from '../../excel'
import type { DemoName } from '../../state'

const DEMO_NAMES: Record<DemoName, string> = { mic: 'Demo mic (3 terapeuți, 10 copii)', mare: 'Demo mare (6 terapeuți, 20 copii)' }

const scrollTopSmooth = () =>
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

/** What to tell the coordinator when the shared copy on the server is out of reach. */
const SYNC_MESSAGES: Partial<Record<SyncStatus, string>> = {
  offline: 'Serverul nu răspunde: modificările sunt salvate doar în acest browser. Se reîncearcă la următoarea modificare.',
  conflict:
    'Altcineva a salvat orarul între timp, așa că modificările de aici nu au mai fost trimise. Reîncărcați pagina pentru versiunea comună (exportați întâi în Excel ce vreți să păstrați).',
  unreadable: 'Orarul de pe server nu a putut fi citit și a rămas neatins; modificările sunt salvate doar în acest browser.',
}

/** Shown instead of a proposal when Echilibrează finds nothing to change. */
export const NOTHING_TO_BALANCE =
  'Echilibrează nu a găsit nicio schimbare care să îmbunătățească orarul fără a încălca regulile obligatorii (de exemplu, terapeuții sunt aproape plini).'

/** How long "Se generează…" shows, so the click visibly does something even though generating is instant. */
const GENERATE_BEAT_MS = 450

/** App root: toolbar, the panel of unplaced sessions and warnings, and the grid (base week or proposal). */
export function Planner() {
  const app = useAppState()
  // The week on screen (usual or current), in the shape every view below was written for.
  const shown = weekOf(app.state)
  const { data, week, proposal, view } = shown
  // Absences always go to the current week, whichever week is on screen.
  const thisWeek = weekOf(app.state, 'current')
  const [tab, setTab] = useState<'orar' | 'date'>('orar')
  const [childId, setChildId] = useState('')
  const [focus, setFocus] = useState<StatusFocus>(null)
  const [reveal, setReveal] = useState<RevealRequest | null>(null)
  const [generating, setGenerating] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const { toasts, show, dismiss } = useToasts()
  useEffect(() => {
    const text = SYNC_MESSAGES[app.sync]
    if (text) show({ tone: 'error', text, actions: app.sync === 'conflict' ? [{ label: 'Reîncarcă', run: () => location.reload() }] : undefined })
  }, [app.sync, show])

  // Set by generate(), so the effect below reacts to a fresh proposal only, not one restored by undo or reload.
  const fresh = useRef(false)
  useEffect(() => {
    if (!proposal || !fresh.current) return
    fresh.current = false
    if (tab === 'orar') scrollTopSmooth() // the results bar is at the top
  }, [proposal, tab])

  function generate(kind: ProposalKind = 'generate') {
    if (generating) return
    // The proposal shows only on Orar; left on Date it could be approved unseen.
    setReveal(null)
    setTab('orar')
    setGenerating(true)
    setFocus(null)
    timer.current = window.setTimeout(() => {
      fresh.current = true
      if (kind === 'optimize') app.optimize()
      else if (kind === 'generate') app.generate()
      else if (!app.balance()) {
        fresh.current = false // no proposal is coming to scroll to
        show({ text: NOTHING_TO_BALANCE })
      }
      setGenerating(false)
    }, GENERATE_BEAT_MS)
  }

  // A toast after each action that replaces data, with "Anulează" to take it back.
  const withUndo = (rec: UndoRecord, text: string, extra: { label: string; run: () => void }[] = []) =>
    show({
      text,
      actions: [
        ...extra,
        {
          label: 'Anulează',
          run: () => {
            if (!app.undoRecord(rec)) show({ tone: 'error', text: 'Nu se mai poate anula: orarul s-a schimbat între timp.' })
          },
        },
      ],
    })

  // "Marți 9.00-10.00 D.B. (A.A.)": a session as named in a toast.
  const slot = (s: Pick<Session, 'day' | 'start' | 'end' | 'therapistId' | 'childIds'>) => {
    const kids = s.childIds.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
    const name = data.therapists.find((t) => t.id === s.therapistId)?.name ?? s.therapistId
    return `${DAY_NAMES[s.day]} ${sheetTime(s.start)}-${sheetTime(s.end)} ${kids} (terapeut ${name})`
  }
  // Grid edits, only on the base week: with a proposal open the grid is read-only.
  const edit: GridEdit | undefined = proposal
    ? undefined
    : {
        addSession: (n) => {
          withUndo(app.addSession(n), `Ședință adăugată și fixată: ${slot(n)}.`)
        },
        removeSession: (s) => {
          withUndo(app.removeSession(s.id), `Ședință eliminată: ${slot(s)}.`)
        },
        unpin: (s) => {
          withUndo(app.unpin(s.id), `Ședință eliberată: ${slot(s)}. Generează o poate muta.`)
        },
        setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean, kind: 'roșu' | 'pauză' = 'roșu') => {
          const rec = app.setBlocked(therapistId, day, start, end, blocked, kind)
          const name = data.therapists.find((t) => t.id === therapistId)?.name ?? therapistId
          const when = `${name}, ${DAY_NAMES[day].toLowerCase()} ${sheetTime(start)}-${sheetTime(end)}`
          const text = kind === 'pauză'
            ? (blocked ? `Pauză fixă adăugată: ${when}.` : `Pauză ștearsă: ${when}.`)
            : (blocked ? `Interval blocat: ${when}.` : `Interval deblocat: ${when}.`)
          withUndo(rec, text)
        },
      }

  // A therapist's name or a child's initials, for toasts.
  const nameOf = (who: Who) =>
    'childId' in who
      ? data.children.find((c) => c.id === who.childId)?.initials ?? who.childId
      : data.therapists.find((t) => t.id === who.therapistId)?.name ?? who.therapistId

  const toggleAbsent = (who: Who, day: Day) => {
    const from = absentIn(app.state, who, day)
    const rec = app.toggleAbsent(who, day)
    const when = `${nameOf(who)}, ${DAY_NAMES[day].toLowerCase()}`
    if (from === 'usual') withUndo(rec, `Absență anulată în săptămâna obișnuită${app.state.current ? ' și în cea curentă' : ''}: ${when}.`)
    else if (from) withUndo(rec, `Absență anulată în săptămâna curentă: ${when}.`)
    else {
      const released = thisWeek.week.sessions.some((s) => s.pinned && s.day === day && involves(s, who))
      const note = released ? ' Ședințele fixate din acea zi au fost eliberate.' : ''
      withUndo(rec, `Absență marcată în săptămâna curentă: ${when}.${note}`, [{ label: 'Generează', run: () => generate() }])
    }
  }

  // Several days picked at once: one action, one toast naming every day, one Anulează for all of them.
  const toggleAbsentDays = (who: Who, days: Day[]) => {
    if (days.length === 1) return toggleAbsent(who, days[0])
    const clearing = absentIn(app.state, who, days[0]) !== null
    const released = !clearing && thisWeek.week.sessions.some((s) => s.pinned && days.includes(s.day) && involves(s, who))
    const rec = app.toggleAbsentDays(who, days)
    const when = `${nameOf(who)}, ${days.map((d) => DAY_NAMES[d].toLowerCase()).join(', ')}`
    if (clearing) withUndo(rec, `Absențe anulate: ${when}.`)
    else {
      const note = released ? ' Ședințele fixate din acele zile au fost eliberate.' : ''
      withUndo(rec, `Absențe marcate în săptămâna curentă: ${when}.${note}`, [{ label: 'Generează', run: () => generate() }])
    }
  }

  // With a proposal open, the week as approving it would leave it.
  const approved = approve(shown)
  // What Aprobă applies (after Optimizează, only the ticked children's changes): the results, the panel and the grid show it.
  const toApprove = effectiveProposal(shown)
  // After Optimizează or Echilibrează, the changes by child for the per-child checkboxes; null after Generează (all or nothing).
  const changes = proposal && shown.accepted ? proposalChanges(shown) : null

  const switchView = (to: View) => {
    if (to === view) return
    const rec = app.setView(to)
    setFocus(null)
    if (proposal) withUndo(rec, `Ați trecut la ${WEEK_NAMES[to]}; propunerea deschisă a fost închisă.`)
  }

  // Sessions left out of a week: the open proposal's uncovered ones for the week on screen, else the week's unplaced.
  const unplacedIn = (v: View) =>
    v === view && proposal ? proposal.filter((i) => i.status === 'uncovered').length : (weekOf(app.state, v).week.unplaced?.length ?? 0)

  return (
    <>
      <Toolbar
        data={data}
        hasProposal={!!proposal}
        view={view}
        absentWeek={(t, d) => absentIn(app.state, t, d)}
        generating={generating}
        exportWeek={approved.week}
        exportData={data}
        onImport={(result: ImportResult) => {
          withUndo(app.importResult(result), `Import reușit: ${result.data.therapists.length} terapeuți, ${result.data.children.length} copii.`)
        }}
        onResetDemo={(which: DemoName) => {
          const rec = app.resetDemo(which)
          setChildId('')
          withUndo(rec, `S-a încărcat ${DEMO_NAMES[which]}.`)
        }}
        onToggleAbsent={toggleAbsent}
        onToggleAbsentDays={toggleAbsentDays}
        onGenerate={() => generate()}
        onOptimize={() => generate('optimize')}
        onBalance={() => generate('balance')}
        keepTherapist={app.state.keepTherapist}
        onKeepTherapist={app.setKeepTherapist}
        onApprove={() => {
          const part = changes && shown.accepted
            ? `Modificările pentru ${changes.filter((c) => shown.accepted!.includes(c.childId)).length} din ${count(changes.length, 'copil', 'copii')} au fost aprobate`
            : 'Propunerea a fost aprobată'
          const text = view === 'current'
            ? `${part} pentru săptămâna curentă; săptămâna obișnuită rămâne neschimbată.`
            : changes ? `${part}; ele fac parte acum din săptămâna obișnuită.` : 'Propunerea a devenit noua săptămână obișnuită.'
          withUndo(app.approve(), text)
        }}
        onDiscard={() => {
          withUndo(app.discard(), 'Ați renunțat la propunere.')
        }}
        onNotify={show}
        undoLabel={app.undoLabel}
        redoLabel={app.redoLabel}
        onUndo={app.undo}
        onRedo={app.redo}
      />
      <nav className="tabs" aria-label="Secțiuni">
        {/* The grid remounts on its tab, so an old "Arată în orar" request must not scroll it again. */}
        <button className="btn" aria-pressed={tab === 'orar'} onClick={() => { setReveal(null); setTab('orar') }}>
          Orar<UnplacedBadge n={unplacedIn(view)} />
        </button>
        <button className="btn" aria-pressed={tab === 'date'} onClick={() => { setReveal(null); setTab('date') }}>
          <span>Date<span className="tabs__long">: terapeuți, copii, compatibilități, grupuri</span></span>
        </button>
        <div className="tabs__view" role="group" aria-label="Săptămâna afișată">
          <button className="btn" aria-pressed={view === 'usual'} onClick={() => switchView('usual')}>
            Săptămâna obișnuită<UnplacedBadge n={unplacedIn('usual')} />
          </button>
          <button className="btn" aria-pressed={view === 'current'} onClick={() => switchView('current')}>
            Săptămâna curentă<UnplacedBadge n={unplacedIn('current')} />
          </button>
        </div>
      </nav>
      {/* keyed by tab, so switching tabs replays the page's short fade-in */}
      <main className="page" key={tab}>
        {tab === 'date' ? <Editors data={data} week={week} onChange={app.editData} /> : <>
        <WeekNote
          state={app.state}
          onBack={() => {
            const question = revertQuestion(app.state)
            if (question && !window.confirm(question)) return
            withUndo(app.backToUsual(), 'Săptămâna curentă a revenit la săptămâna obișnuită.')
          }}
        />
        <ImportWarnings warnings={app.state.importWarnings} onDismiss={app.dismissImportWarnings} />
        {toApprove && <ResultsBar proposal={toApprove} week={week} data={data} focus={focus} onFocus={setFocus} balance={shown.proposalKind === 'balance'} />}
        {changes && (
          <ChildApproval data={data} changes={changes} accepted={shown.accepted ?? []} onToggle={app.setAccepted} onAll={app.setAllAccepted} />
        )}
        <ProposalPanel
          data={data}
          week={week}
          proposal={toApprove}
          unplacedReasons={shown.unplacedReasons}
          usual={view === 'current' && app.state.current ? app.state.week.sessions : undefined}
          onReveal={(s: Session) => setReveal((r) => ({ sessionId: s.id, day: s.day, n: (r?.n ?? 0) + 1 }))}
          onPlace={(s: Session, at: Session) => {
            withUndo(app.placeAnyway(s.id, at), `Ședință plasată oricum și fixată: ${slot(at)}.`)
          }}
          onMove={(fix: GapFix) => {
            const what = fix.moves.length > 1 ? 'Ședințe mutate oricum și fixate' : 'Ședință mutată oricum și fixată'
            withUndo(app.moveAnyway(fix), `${what}: ${fix.moves.map((m) => slot(m.to)).join('; ')}.`)
          }}
        />
        <EmptyState data={data} week={week} />
        <ChildFilter data={data} week={week} proposal={toApprove} childId={childId} onSelect={setChildId} />
        <Legend hasProposal={!!proposal} />
        <Grid
          data={data}
          week={week}
          proposal={toApprove}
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

const WEEK_NAMES: Record<View, string> = { usual: 'săptămâna obișnuită', current: 'săptămâna curentă' }

/** Count of sessions a week leaves out, beside its tab or switch; nothing when there are none. */
function UnplacedBadge({ n }: { n: number }) {
  if (!n) return null
  return (
    <span className="badge badge--unplaced">
      {' '}{n}<span className="sr-only"> {n === 1 ? 'neplasată' : 'neplasate'}</span>
    </span>
  )
}

/**
 * The question asked before "Revino la săptămâna obișnuită" throws away the current week's changed sessions
 * (approved proposals or sessions edited by hand), or null when no session would be lost.
 */
export function revertQuestion(state: AppState): string | null {
  const n = weekDiff(state)?.sessions ?? 0
  if (!n) return null
  return `Săptămâna curentă are ${count(n, 'ședință schimbată', 'ședințe schimbate')} față de săptămâna obișnuită, inclusiv modificările aprobate. ` +
    `Dacă reveniți la săptămâna obișnuită, ${n === 1 ? 'aceasta se pierde' : 'acestea se pierd'}. Continuați?`
}

/** One line saying how the current week differs from the usual one; in the current week, with the way back. */
export function WeekNote({ state, onBack }: { state: AppState; onBack: () => void }) {
  const diff = weekDiff(state)
  if (state.view === 'usual' && !diff) return null
  if (!diff) return <p className="week-note">Săptămâna curentă este la fel ca săptămâna obișnuită.</p>
  const name = (a: Who) =>
    'childId' in a
      ? state.data.children.find((c) => c.id === a.childId)?.initials ?? a.childId
      : state.data.therapists.find((t) => t.id === a.therapistId)?.name ?? a.therapistId
  const parts = [
    diff.absences.length > 0 &&
      `${diff.absences.length === 1 ? 'absență' : 'absențe'}: ${diff.absences.map((a) => `${name(a)} ${DAY_NAMES[a.day].toLowerCase()}`).join(', ')}`,
    diff.sessions > 0 && count(diff.sessions, 'ședință schimbată', 'ședințe schimbate'),
    diff.blocks && 'blocaje sau pauze schimbate',
  ].filter(Boolean).join('; ')
  return state.view === 'current' ? (
    <p className="week-note week-note--current">
      <span className="week-note__text">Față de săptămâna obișnuită: {parts}.</span>{' '}
      <button className="btn" onClick={onBack}>Revino la săptămâna obișnuită</button>
    </p>
  ) : (
    <p className="week-note">Săptămâna curentă are modificări ({parts}); săptămâna obișnuită rămâne așa cum este.</p>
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
  /** The usual week's sessions, given while the current week is on screen: its messages compare against them. */
  usual?: Session[]
  /** "Arată în orar": scroll the grid to this uncovered session's old slot. Only for an open proposal. */
  onReveal?: (session: Session) => void
  /** "Plasează oricum": put the uncovered session at `at`, one of the nearest slots that only bend a limit. */
  onPlace?: (session: Session, at: Session) => void
  /** "Mută oricum": apply a long wait's smallest fix. Offered only while no proposal is open. */
  onMove?: (fix: GapFix) => void
}

/** A warning, as far as telling whether the base week already had it goes. */
const warningKey = (v: Violation) => [v.code, v.day, v.childId, v.therapistId].join('|')

/**
 * Red panel of sessions that are not placed: the open proposal's uncovered items, or, with no
 * proposal, the base week's unplaced sessions with their last reasons. One line per session, with its
 * "De ce nu" folded away; the reason codes are only a tooltip, as "De ce nu" says the same in full.
 * Child waits are soft, so they sit apart in a closed "Avertismente" section, each marked new or not.
 */
export function ProposalPanel({ data, week, proposal, unplacedReasons, usual, onReveal, onPlace, onMove }: PanelProps) {
  const missing = proposal
    ? proposal.filter((i) => i.status === 'uncovered').map(({ session, reasons }) => ({ session, reasons }))
    : (week.unplaced ?? []).map((session) => ({
        session,
        // Ids come from imported files: an id like "constructor" must not reach Object.prototype.
        reasons: Object.hasOwn(unplacedReasons, session.id) ? unplacedReasons[session.id] : [],
      }))
  const shown: Week = proposal ? { sessions: placedSessions(proposal) } : week
  const warnings = validate(shown, data).filter((v) => !isHard(v.code))
  // With a proposal open, the warnings the week already had before it.
  const before = proposal ? new Set(validate(week, data).filter((v) => !isHard(v.code)).map(warningKey)) : null
  // Messages: what the proposal changes, or, in an approved current week, how it differs from the usual week.
  const messages = proposal ? { before: week.sessions, note: 'pentru familiile și terapeuții cu orar schimbat' }
    : usual ? { before: usual, note: 'față de săptămâna obișnuită, pentru familiile și terapeuții cu orar schimbat' }
    : null
  const changed = messages ? changeMessages(data, messages.before, shown.sessions) : []
  if (!proposal && !missing.length && !warnings.length && !changed.length) return null
  // Each long wait's fix sits under the first warning of that child and day (a day may have two waits).
  const fixes = !proposal && onMove && warnings.some((v) => v.code === 'childGap') ? gapFixes(week.sessions, data) : []
  const fixesFor = (v: Violation, i: number) =>
    v.code === 'childGap' && warnings.findIndex((w) => w.code === 'childGap' && w.childId === v.childId && w.day === v.day) === i
      ? fixes.filter((f) => f.childId === v.childId && f.day === v.day)
      : []

  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  // A deleted therapist's sessions wait in Neplasate; they have no column to show them in.
  const therapist = (id: string) => {
    const name = data.therapists.find((t) => t.id === id)?.name
    return name ? `terapeut ${name}` : 'terapeut șters'
  }
  const hoursOf = (childId: string) =>
    `(${hours(childMinutes(shown, childId))} h din ${hours(data.children.find((c) => c.id === childId)?.weeklyMinutes ?? 0)} h)`

  return (
    <>
      {missing.length > 0 ? (
        <aside className="uncovered uncovered--compact" aria-labelledby="neacoperite">
          <h2 className="uncovered__title" id="neacoperite">Neplasate ({missing.length})</h2>
          <ul className="uncovered__list">
            {missing.map(({ session: s, reasons }, i) => (
              <li
                key={s.id}
                className="uncovered__item"
                style={{ '--i': Math.min(i, 12) } as CSSProperties}
                title={reasons.length ? reasons.map((r) => REASON_TAGS[r]).join(', ') : undefined}
              >
                <div className="uncovered__head">
                  <span className="uncovered__session">
                    {DAY_NAMES[s.day]} {sheetTime(s.start)}-{sheetTime(s.end)} {initials(s.childIds)} ({therapist(s.therapistId)})
                  </span>
                  {proposal && onReveal && data.therapists.some((t) => t.id === s.therapistId) && (
                    <button className="btn uncovered__show" onClick={() => onReveal(s)}>
                      Arată în orar<span className="sr-only">: {DAY_NAMES[s.day]} {sheetTime(s.start)} {initials(s.childIds)}</span>
                    </button>
                  )}
                </div>
                <WhyNot session={s} week={shown.sessions} data={data} onPlace={onPlace} />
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
            {warnings.map((v, i) => {
              const isNew = before && !before.has(warningKey(v))
              return (
                <li key={i} className={isNew ? 'uncovered__warning uncovered__warning--new' : 'uncovered__warning'}>
                  {before && (
                    <span className={isNew ? 'warnings__age warnings__age--new' : 'warnings__age'}>{isNew ? 'nou' : 'există deja'}</span>
                  )}{' '}
                  <span className="chip chip--warn">{REASON_TAGS[v.code]}</span>{' '}
                  {v.day !== undefined && DAY_NAMES[v.day]} {v.childId ? initials([v.childId]) : v.therapistId ? therapist(v.therapistId) : ''}: {REASONS[v.code]}
                  {v.code === 'childHours' && v.childId && ` ${hoursOf(v.childId)}`}
                  {fixesFor(v, i).map((f, j) => !f.bends.length ? (
                    // Within Optimizează's limits: it does this itself, so there is nothing to force.
                    <p key={j} className="gap-fix">
                      <span className="gap-fix__text">Se poate rezolva cu mutări mici (cel mult o oră, în aceeași parte a zilei): apăsați Optimizează.</span>
                    </p>
                  ) : (
                    <p key={j} className="gap-fix">
                      <span className="gap-fix__text">{gapFixText(f, data)}</span>{' '}
                      <button
                        className="btn gap-fix__move"
                        aria-label={`Mută oricum: ${initials([f.childId])} ${DAY_NAMES[f.day].toLowerCase()}`}
                        onClick={() => onMove!(f)}
                      >
                        Mută oricum
                      </button>
                    </p>
                  ))}
                </li>
              )
            })}
          </ul>
        </details>
      )}
      {messages && <Messages messages={changed} note={messages.note} />}
    </>
  )
}

/**
 * "De ce nu" per compatible therapist, folded, and the nearest slots that only bend a limit, each with its own
 * "Plasează oricum"; a slot on another day says so first, in bold.
 */
function WhyNot({ session, week, data, onPlace }: { session: Session; week: Session[]; data: PlannerData; onPlace?: PanelProps['onPlace'] }) {
  const ex = explainUncovered(session, week, data)
  const { lines, candidates } = whyNot(session, week, data, ex)
  return (
    <details className="why-not">
      <summary className="why-not__title">
        De ce nu
        {candidates.length > 0 && onPlace && <span className="why-not__hint"> · se poate plasa oricum</span>}
      </summary>
      <ul className="why-not__list">
        {lines.map((l, i) => <li key={i} className="why-not__line">{l}</li>)}
      </ul>
      {candidates.length > 0 && (
        <p className="why-not__nearest-title">{candidates.length > 1 ? 'Cele mai apropiate variante:' : 'Cea mai apropiată variantă:'}</p>
      )}
      {candidates.map(({ otherDay, text }, i) => (
        <p key={i} className="why-not__nearest">
          <span className="why-not__nearest-text">
            {otherDay && <strong className="why-not__other-day">altă zi:</strong>}{otherDay && ' '}{text}
          </span>{' '}
          {onPlace && (
            <button
              className="btn why-not__place"
              aria-label={`Plasează oricum: ${otherDay ? 'altă zi, ' : ''}${text}`}
              onClick={() => onPlace(session, ex.candidates[i].session)}
            >
              Plasează oricum
            </button>
          )}
        </p>
      ))}
    </details>
  )
}

/** Selects the text (so Ctrl+C works even if copying is refused) and copies it; plain-http pages have no clipboard API. */
async function copy(area: HTMLTextAreaElement | null) {
  if (!area) return
  area.select()
  try {
    await navigator.clipboard.writeText(area.value)
  } catch {
    document.execCommand('copy')
  }
}

/** Copies text that has no textarea on screen, through a short-lived one. */
async function copyText(text: string) {
  const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true })
  document.body.append(area)
  await copy(area)
  area.remove()
}

/** Ready-to-send texts for each family and therapist whose week changes, one by one or all at once. */
function Messages({ messages, note }: { messages: Message[]; note: string }) {
  const areas = useRef(new Map<string, HTMLTextAreaElement>())
  if (!messages.length) return null
  return (
    <details className="warnings messages">
      <summary className="warnings__summary messages__summary">
        Mesaje de trimis ({messages.length})
        <span className="warnings__note">{note}</span>
      </summary>
      <button className="btn messages__copy-all" onClick={() => void copyText(messages.map((m) => m.text).join('\n\n'))}>
        Copiază toate<span className="sr-only"> mesajele</span>
      </button>
      <ul className="messages__list">
        {messages.map((m) => (
          <li key={m.key} className="messages__item">
            <textarea
              ref={(el) => void (el ? areas.current.set(m.key, el) : areas.current.delete(m.key))}
              className="messages__text"
              aria-label={`Mesaj pentru ${m.label}`}
              readOnly
              rows={m.text.split('\n').length}
              value={m.text}
            />
            <button className="btn" onClick={() => void copy(areas.current.get(m.key) ?? null)}>
              Copiază<span className="sr-only"> mesajul pentru {m.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
