import { DAY_NAMES } from '../../model'
import type { PlannerData, Proposal, ProposalStatus, ReasonCode, Week } from '../../model'
import { validate } from '../../engine'
import { isHard } from '../../engine/validate'
import { approve, useAppState } from '../../state'
import { Grid } from '../grid'
import { sheetTime } from '../grid/layout'
import { REASONS } from '../reasons'
import { Toolbar } from '../toolbar'
import { Editors } from '../editors'
import { EmptyState } from '../empty'
import { ChildFilter } from '../filter'
import { useState } from 'react'

/** App root: toolbar, the panel of unplaced sessions and warnings, and the grid (base week or proposal). */
export function Planner() {
  const app = useAppState()
  const { data, week, proposal } = app.state
  const [tab, setTab] = useState<'orar' | 'date'>('orar')
  const [childId, setChildId] = useState('')

  return (
    <>
      <Toolbar
        data={data}
        hasProposal={!!proposal}
        exportWeek={approve(app.state).week}
        onImport={app.importResult}
        onResetDemo={app.resetDemo}
        onToggleAbsent={app.toggleAbsent}
        onGenerate={app.generate}
        onApprove={app.approve}
        onDiscard={app.discard}
      />
      <nav className="tabs" aria-label="Secțiuni">
        <button className="btn" aria-pressed={tab === 'orar'} onClick={() => setTab('orar')}>Orar</button>
        <button className="btn" aria-pressed={tab === 'date'} onClick={() => setTab('date')}>
          <span>Date<span className="tabs__long">: terapeuți, copii, compatibilități, grupuri</span></span>
        </button>
      </nav>
      <main className="page">
        {tab === 'date' ? <Editors data={data} week={week} onChange={app.editData} /> : <>
        <ImportWarnings warnings={app.state.importWarnings} onDismiss={app.dismissImportWarnings} />
        <ProposalPanel data={data} week={week} proposal={proposal} unplacedReasons={app.state.unplacedReasons} />
        <EmptyState data={data} week={week} />
        <ChildFilter data={data} week={week} proposal={proposal} childId={childId} onSelect={setChildId} />
        <Grid data={data} week={week} proposal={proposal} onSlotClick={app.toggleSlot} highlightChildId={childId || undefined} />
        </>}
      </main>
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
}

/**
 * Red panel of sessions that are not placed: the open proposal's uncovered items, or, with no
 * proposal, the base week's unplaced sessions with their last reasons. Child gaps are soft, so
 * they are listed apart as warnings.
 */
export function ProposalPanel({ data, week, proposal, unplacedReasons }: PanelProps) {
  const count = (status: ProposalStatus) => proposal?.filter((i) => i.status === status).length ?? 0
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
    <aside className={missing.length ? 'uncovered' : 'uncovered uncovered--empty'} aria-labelledby="neacoperite">
      <h2 className="uncovered__title" id="neacoperite">
        {missing.length ? `${label} (${missing.length})` : 'Toate ședințele au fost plasate.'}
      </h2>
      {proposal && (
        <p>
          Păstrate: {count('kept')} · Mutate: {count('moved')} · Neacoperite: {missing.length}
        </p>
      )}
      {missing.length > 0 && (
        <ul className="uncovered__list">
          {missing.map(({ session: s, reasons }) => (
            <li key={s.id} className="uncovered__item">
              <div className="uncovered__session">
                {DAY_NAMES[s.day]} {sheetTime(s.start)}-{sheetTime(s.end)} {initials(s.childIds)} ({therapist(s.therapistId)})
              </div>
              <ul className="uncovered__reasons">
                {reasons.map((r) => (
                  <li key={r} className={isHard(r) ? undefined : 'uncovered__warning'}>
                    {REASONS[r]}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <>
          <h3 className="uncovered__subtitle">Avertismente ({warnings.length})</h3>
          <ul className="uncovered__warnings">
            {warnings.map((v, i) => (
              <li key={i} className="uncovered__warning">
                {v.day !== undefined && DAY_NAMES[v.day]} {initials(v.childId ? [v.childId] : [])}: {REASONS[v.code]}
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  )
}
