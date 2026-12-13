import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { demoData, demoWeek, hm } from '../../model'
import type { GapFix } from '../../engine'
import { gapFixText } from './gapFix'
import { ProposalPanel } from '.'

const from = demoWeek.sessions.find((s) => s.id === 's-3-870')! // D.C. with Ș., Thursday 14:30–16:00
const fix = (to: Partial<typeof from>, bends: GapFix['bends'], extra: GapFix['moves'] = []): GapFix =>
  ({ childId: 'dc', day: 3, wait: 270, moves: [{ from, to: { ...from, ...to } }, ...extra], bends })

// D.C. Thursday needs a big move; D.C. Monday only a small one that Optimizează makes itself.
vi.mock('../../engine/gaps', () => ({
  gapFixes: () => [
    fix({ start: hm(12, 30), end: hm(14) }, ['bigShift', 'otherHalf']),
    { ...fix({ start: hm(15, 30), end: hm(16, 30) }, []), day: 0 },
  ],
}))

describe('gapFixText', () => {
  it('names a big shift and a change of half of the day', () => {
    expect(gapFixText(fix({ start: hm(12, 30), end: hm(14) }, ['bigShift', 'otherHalf']), demoData)).toBe(
      'Cea mai mică schimbare: mută 14:30–16:00 (terapeut Ș.) la 12:30–14:00, cu 2 h mai devreme, ' +
        'trece în cealaltă parte a zilei (după ora 13 → înainte de 13).',
    )
  })

  it('names a later shift within the same half', () => {
    expect(gapFixText(fix({ start: hm(16), end: hm(17, 30) }, ['bigShift']), demoData)).toBe(
      'Cea mai mică schimbare: mută 14:30–16:00 (terapeut Ș.) la 16:00–17:30, cu 1,5 h mai târziu.',
    )
  })

  it('names another day, and a second moved session with its child', () => {
    const other = demoWeek.sessions.find((s) => s.id === 'aa-3-480')!
    const mn = { ...other, id: 'x', childIds: ['mn'] }
    expect(gapFixText(fix({ day: 2, start: hm(14, 30), end: hm(16) }, ['otherDay'], [{ from: mn, to: { ...mn, start: hm(9), end: hm(11) } }]), demoData)).toBe(
      'Cea mai mică schimbare: mută 14:30–16:00 (terapeut Ș.) la 14:30–16:00, în altă zi: miercuri; ' +
        'mută 08:00–10:00 (M.N., terapeut A.A.) la 09:00–11:00, cu 1 h mai târziu.',
    )
  })
})

describe('Avertismente', () => {
  it('offers Mută oricum under the long wait it fixes, only with no proposal open', () => {
    const panel = (proposal: null | []) => renderToStaticMarkup(
      <ProposalPanel data={demoData} week={demoWeek} proposal={proposal} unplacedReasons={{}} onMove={() => {}} />,
    )
    const html = panel(null)
    expect(html.match(/Mută oricum<\/button>/g)).toHaveLength(1)
    expect(html).toContain('Joi D.C.: ')
    expect(html).toContain('cu 2 h mai devreme')
    expect(panel([])).not.toContain('Mută oricum')
  })

  it('sends a wait that small moves can fix to Optimizează, with no Mută oricum', () => {
    const html = renderToStaticMarkup(
      <ProposalPanel data={demoData} week={demoWeek} proposal={null} unplacedReasons={{}} onMove={() => {}} />,
    )
    expect(html).toContain('Se poate rezolva cu mutări mici (cel mult o oră, în aceeași parte a zilei): apăsați Optimizează.')
    expect(html.match(/Mută oricum<\/button>/g)).toHaveLength(1)
  })
})
