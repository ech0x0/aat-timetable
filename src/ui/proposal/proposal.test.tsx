import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { exportXlsx, importXlsx } from '../../excel'
import { demoData, demoWeek } from '../../model'
import { applyImport } from '../../state'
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
})
