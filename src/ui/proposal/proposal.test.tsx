import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { exportXlsx, importXlsx } from '../../excel'
import { demoData, demoWeek } from '../../model'
import type { Proposal } from '../../model'
import { applyImport } from '../../state'
import { ResultsBar } from '../results'
import { ProposalPanel } from '.'

describe('ProposalPanel', () => {
  it('renders imported unplaced sessions whose ids name Object.prototype members', async () => {
    const [a, b] = demoWeek.sessions
    const week = { sessions: demoWeek.sessions.slice(2), unplaced: [{ ...a, id: 'constructor' }, { ...b, id: '__proto__' }] }
    const state = applyImport(await importXlsx(await (await exportXlsx(demoData, week)).arrayBuffer()))
    expect(state.week.unplaced?.map((s) => s.id)).toEqual(['constructor', '__proto__'])
    const html = renderToStaticMarkup(
      <ProposalPanel data={state.data} week={state.week} proposal={null} unplacedReasons={state.unplacedReasons} />,
    )
    expect(html).toContain('Neplasate (2)')
  })

  it('shows reason tags and a jump button for uncovered sessions of an open proposal', () => {
    const [a, ...rest] = demoWeek.sessions
    const proposal: Proposal = [
      { session: a, status: 'uncovered', reasons: ['childUnavailable', 'dailyCap'] },
      ...rest.map((session) => ({ session, status: 'kept' as const, reasons: [] })),
    ]
    const html = renderToStaticMarkup(
      <ProposalPanel data={demoData} week={demoWeek} proposal={proposal} unplacedReasons={{}} onReveal={() => {}} />,
    )
    expect(html).toContain('Neacoperite (1)')
    expect(html).toContain('Copil indisponibil')
    expect(html).toContain('Limită zilnică')
    expect(html).toContain('Arată în orar')
  })

  it('says everything was placed when the proposal has no uncovered session', () => {
    const proposal: Proposal = demoWeek.sessions.map((session) => ({ session, status: 'kept', reasons: [] }))
    const html = renderToStaticMarkup(<ProposalPanel data={demoData} week={demoWeek} proposal={proposal} unplacedReasons={{}} />)
    expect(html).toContain('Toate ședințele au fost plasate.')
  })
})

describe('ResultsBar', () => {
  it('counts kept, moved and uncovered sessions and marks the picked one', () => {
    const [a, b, ...rest] = demoWeek.sessions
    const proposal: Proposal = [
      { session: a, status: 'moved', from: a, reasons: [] },
      { session: b, status: 'uncovered', reasons: ['noFreeSlot'] },
      ...rest.map((session) => ({ session, status: 'kept' as const, reasons: [] })),
    ]
    const html = renderToStaticMarkup(<ResultsBar proposal={proposal} focus="moved" onFocus={() => {}} />)
    // the final values are always in the screen-reader text, whatever the animation shows
    expect(html).toContain(`<span class="sr-only">${rest.length}</span>`)
    expect(html).toMatch(/results__tile--moved[^"]*" aria-pressed="true"/)
    expect(html).toMatch(/results__tile--uncovered[^"]*" aria-pressed="false"/)
  })
})
