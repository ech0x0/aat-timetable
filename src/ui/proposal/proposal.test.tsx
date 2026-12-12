import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { exportXlsx, importXlsx } from '../../excel'
import { demoData, demoWeek } from '../../model'
import type { Proposal } from '../../model'
import { applyImport } from '../../state'
import { ResultsBar } from '../results'
import { ProposalPanel } from '.'
import { generate } from '../../engine'
import { toggleAbsent } from '../../state'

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
      <ProposalPanel data={demoData} week={demoWeek} proposal={proposal} unplacedReasons={{}} onReveal={() => {}} onPlace={() => {}} />,
    )
    expect(html).toContain('Neacoperite (1)')
    expect(html).toContain('Copil indisponibil')
    expect(html).toContain('Limită zilnică')
    expect(html).toContain('Arată în orar')
    // "De ce nu" per compatible therapist of D.B. (A.A. and L.), and the nearest slot with "Plasează oricum".
    expect(html).toContain('De ce nu')
    expect(html).toMatch(/<li class="why-not__line">A\.A\.: /)
    expect(html).toMatch(/<li class="why-not__line">L\.: /)
    expect(html).toContain('Plasează oricum')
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
      { session: a, status: 'moved', from: { ...a, start: a.start + 60, end: a.end + 60 }, reasons: ['blocked'] },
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

describe('ProposalPanel messages', () => {
  it('offers a ready-to-send message for each family whose week changes', () => {
    const data = toggleAbsent(demoData, 'l', 1)
    const html = renderToStaticMarkup(<ProposalPanel data={data} week={demoWeek} proposal={generate(demoWeek, data)} unplacedReasons={{}} />)
    expect(html).toMatch(/Mesaje de trimis \(\d+\)/)
    expect(html).toContain('aria-label="Mesaj pentru A.S."')
  })
})

describe('ProposalPanel weekly hours target', () => {
  it('warns about a child below their weekly target, with the hours', () => {
    const data = { ...demoData, children: demoData.children.map((c) => (c.id === 'as' ? { ...c, weeklyMinutes: 300 } : c)) }
    const html = renderToStaticMarkup(<ProposalPanel data={data} week={demoWeek} proposal={null} unplacedReasons={{}} />)
    expect(html).toContain('Sub ținta de ore')
    expect(html).toContain('(4,5 h din 5 h)')
  })
})

describe('ProposalPanel pauses', () => {
  it('names the fixed pauses that approving the proposal removes', () => {
    const html = renderToStaticMarkup(<ProposalPanel data={demoData} week={demoWeek} proposal={generate(demoWeek, demoData, { optimize: true })} unplacedReasons={{}} />)
    expect(html).toContain('Pauze care se scot (1)')
    expect(html).toMatch(/L\., Luni 12[.:]00-13[.:]00/)
  })
})
