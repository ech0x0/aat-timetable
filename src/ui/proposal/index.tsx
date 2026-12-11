import { DAY_NAMES } from '../../model'
import type { PlannerData, Proposal, ProposalStatus } from '../../model'
import { useAppState } from '../../state'
import { Grid } from '../grid'
import { sheetTime } from '../grid/layout'
import { REASONS } from '../reasons'
import { Toolbar } from '../toolbar'

/** App root: toolbar, the open proposal's uncovered panel, and the grid (base week or proposal). */
export function Planner() {
  const app = useAppState()
  const { data, week, proposal } = app.state
  // shortcut: the grid shows the proposed sessions without kept/moved status until it takes a `proposal` prop.
  const shown = proposal ? { sessions: proposal.filter((i) => i.status !== 'uncovered').map((i) => i.session) } : week

  return (
    <>
      <Toolbar
        data={data}
        hasProposal={!!proposal}
        onToggleAbsent={app.toggleAbsent}
        onGenerate={app.generate}
        onApprove={app.approve}
        onDiscard={app.discard}
      />
      {proposal && <ProposalPanel data={data} proposal={proposal} />}
      <Grid data={data} week={shown} />
    </>
  )
}

function ProposalPanel({ data, proposal }: { data: PlannerData; proposal: Proposal }) {
  const count = (status: ProposalStatus) => proposal.filter((i) => i.status === status).length
  const uncovered = proposal.filter((i) => i.status === 'uncovered')
  const initials = (ids: string[]) =>
    ids.map((id) => data.children.find((c) => c.id === id)?.initials ?? id).join(' + ')
  const therapist = (id: string) => data.therapists.find((t) => t.id === id)?.name ?? id

  return (
    <aside className={uncovered.length ? 'uncovered' : 'uncovered uncovered--empty'} aria-labelledby="neacoperite">
      <h2 className="uncovered__title" id="neacoperite">
        {uncovered.length ? `Neacoperite (${uncovered.length})` : 'Toate ședințele au fost plasate.'}
      </h2>
      <p>
        Păstrate: {count('kept')} · Mutate: {count('moved')} · Neacoperite: {uncovered.length}
      </p>
      {uncovered.length > 0 && (
        <ul className="uncovered__list">
          {uncovered.map(({ session: s, reasons }) => (
            <li key={s.id} className="uncovered__item">
              <div className="uncovered__session">
                {DAY_NAMES[s.day]} {sheetTime(s.start)}-{sheetTime(s.end)} {initials(s.childIds)} ({therapist(s.therapistId)})
              </div>
              <ul className="uncovered__reasons">
                {reasons.map((r) => (
                  <li key={r}>{REASONS[r]}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
