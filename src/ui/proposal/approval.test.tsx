import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoData, hm } from '../../model'
import type { ChildChange } from '../../engine'
import { ChildApproval, describeChange, duration } from './approval'

const s = { id: 'x', day: 1 as const, start: hm(13), end: hm(14), therapistId: 's', childIds: ['ac'] }
const moved: ChildChange = {
  childId: 'ac',
  items: [{ session: s, status: 'moved', from: { ...s, start: hm(15, 30), end: hm(16, 30) }, reasons: ['shortenGap'] }],
  wait: { before: 90, after: 0 },
  linked: ['as'],
}
const other: ChildChange = { childId: 'as', items: [], wait: { before: 0, after: 0 }, linked: [] }

describe('ChildApproval', () => {
  it('says each change, the gain and the largest shift', () => {
    expect(duration(90)).toBe('1 h 30')
    expect(duration(60)).toBe('1 h')
    expect(duration(30)).toBe('30 min')
    expect(describeChange(demoData, moved)).toEqual({
      lines: ['marți 15:30 → 13:00, terapeut Ș.'],
      gain: 'așteptare: 1 h 30 → 0',
      shift: 'cea mai mare mutare: 2 h 30',
    })
  })

  it('measures a part merged into a longer session by how far it really moved', () => {
    // M.B. on Demo mic: 12:00–12:30 joins 10:00–11:00 as 10:00–11:30, so it moved one hour, not two.
    const part = { ...s, start: hm(12), end: hm(12, 30) }
    const merged: ChildChange = { ...moved, items: [{ session: { ...s, start: hm(10), end: hm(11, 30) }, status: 'moved', from: part, reasons: ['merged'] }] }
    expect(describeChange(demoData, merged)).toMatchObject({
      lines: ['marți 12:00 → 10:00–11:30 (unită), terapeut Ș.'],
      shift: 'cea mai mare mutare: 1 h',
    })
  })

  it('gives linked children one checkbox and says why', () => {
    const html = renderToStaticMarkup(
      <ChildApproval data={demoData} changes={[moved, other]} accepted={['ac', 'as']} onToggle={() => {}} onAll={() => {}} />,
    )
    expect(html.match(/type="checkbox"/g)).toHaveLength(1)
    expect(html).toContain('se schimbă împreună cu A.S.')
    expect(html).toContain('Bifează tot')
    expect(html).toContain('Debifează tot')
  })
})
