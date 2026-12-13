import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { exportXlsx, importXlsx } from '../../excel'
import { DAYS, demoData, demoWeek, hm, placedSessions } from '../../model'
import type { Proposal } from '../../model'
import { applyImport, approve, initialState, markAbsent, onView, propose } from '../../state'
import { ResultsBar } from '../results'
import { ProposalPanel, revertQuestion } from '.'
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

  it('lists uncovered sessions of an open proposal compactly: reason codes as a tooltip, De ce nu folded', () => {
    const [a, ...rest] = demoWeek.sessions
    const proposal: Proposal = [
      { session: a, status: 'uncovered', reasons: ['childUnavailable', 'dailyCap'] },
      ...rest.map((session) => ({ session, status: 'kept' as const, reasons: [] })),
    ]
    const html = renderToStaticMarkup(
      <ProposalPanel data={demoData} week={demoWeek} proposal={proposal} unplacedReasons={{}} onReveal={() => {}} onPlace={() => {}} />,
    )
    expect(html).toContain('Neplasate (1)')
    expect(html).toContain('title="Copil indisponibil, Limită zilnică"')
    // no generic reason chips beside the "De ce nu" lines
    expect(html).not.toContain('<span class="chip">')
    expect(html).toContain('<details class="why-not"><summary class="why-not__title">De ce nu')
    expect(html).toContain('Arată în orar')
    // "De ce nu" per compatible therapist of D.B. (A.A. and L.), and the nearest slot with "Plasează oricum".
    expect(html).toContain('De ce nu')
    expect(html).toMatch(/<li class="why-not__line">A\.A\.: /)
    expect(html).toMatch(/<li class="why-not__line">L\.: /)
    expect(html).toContain('Plasează oricum')
  })

  it('offers each nearest slot with its own Plasează oricum and says in bold when one is on another day', () => {
    // A.A. works 6 h on Tuesday and L. and Ș. are absent: Tuesday only past A.A.'s cap, or Monday.
    const data = {
      ...demoData,
      blocks: [...demoData.blocks, ...(['l', 's'] as const).map((therapistId) => ({ therapistId, day: 1 as const, start: hm(8), end: hm(18, 30), kind: 'absent' as const }))],
      children: demoData.children.map((c) => (c.id === 'as' ? { ...c, availability: DAYS.map((day) => ({ day, start: hm(14), end: hm(18, 30) })) } : c)),
    }
    const week = { sessions: [{ id: 'x', day: 1 as const, start: hm(8), end: hm(14), therapistId: 'aa', childIds: ['ac'] }] }
    const s = { id: 'y', day: 1 as const, start: hm(14), end: hm(15), therapistId: 'l', childIds: ['as'] }
    const proposal: Proposal = [...week.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] })), { session: s, status: 'uncovered', reasons: ['blocked'] }]
    const html = renderToStaticMarkup(<ProposalPanel data={data} week={week} proposal={proposal} unplacedReasons={{}} onPlace={() => {}} />)
    expect(html).toContain('Cele mai apropiate variante:')
    expect(html.match(/>Plasează oricum<\/button>/g)).toHaveLength(3)
    expect(html).toContain('<span class="why-not__nearest-text">marți 14:00–15:00 cu A.A. (depășește limita zilnică cu 0,5 h)</span>')
    expect(html).toContain('<span class="why-not__nearest-text"><strong class="why-not__other-day">altă zi:</strong> luni 14:00–15:00 cu L.</span>')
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
    const html = renderToStaticMarkup(<ProposalPanel data={demoData} week={demoWeek} proposal={generate(demoWeek, demoData, { optimize: true, keepTherapist: false })} unplacedReasons={{}} />)
    expect(html).toContain('Pauze care se scot (1)')
    expect(html).toMatch(/L\., Luni 12[.:]00-13[.:]00/)
  })
})

describe('ProposalPanel messages after approving', () => {
  it('keeps the messages, with Copiază toate, on the approved current week', () => {
    const data = toggleAbsent(demoData, 'l', 1)
    const week = { sessions: placedSessions(generate(demoWeek, data)) }
    const html = renderToStaticMarkup(<ProposalPanel data={data} week={week} proposal={null} unplacedReasons={{}} usual={demoWeek.sessions} />)
    expect(html).toMatch(/Mesaje de trimis \(\d+\)/)
    expect(html).toContain('Copiază toate')
    expect(html).toContain('aria-label="Mesaj pentru A.S."')
    // the usual week itself has nothing to compare against
    expect(renderToStaticMarkup(<ProposalPanel data={data} week={week} proposal={null} unplacedReasons={{}} />)).not.toContain('Mesaje de trimis')
  })
})

describe('ProposalPanel warnings', () => {
  it('marks the warnings a proposal brings as new, and the others as already there', () => {
    const base = { sessions: demoWeek.sessions.filter((s) => s.id !== 'aa-0-540') }
    const proposal: Proposal = demoWeek.sessions.map((session) => ({ session, status: 'kept', reasons: [] }))
    const html = renderToStaticMarkup(<ProposalPanel data={demoData} week={base} proposal={proposal} unplacedReasons={{}} />)
    expect(html.match(/warnings__age--new/g)).toHaveLength(1)
    expect(html).toContain('există deja')
    expect(html).toContain('Așteptare lungă')
  })
})

describe('revertQuestion', () => {
  it('asks before Revino only when the current week has changed sessions, with their count', () => {
    const absent = markAbsent(initialState(), 'l', 1)
    expect(revertQuestion(initialState())).toBeNull()
    expect(revertQuestion(absent)).toBeNull()
    const approved = onView(propose(absent), approve)
    expect(revertQuestion(approved)).toMatch(/^Săptămâna curentă are \d+ ședin(ță schimbată|țe schimbate) față de săptămâna obișnuită/)
    expect(revertQuestion(approved)).toContain('Continuați?')
  })
})
