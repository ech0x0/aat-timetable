import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../../model'
import type { Session } from '../../model'
import { Legend } from '../legend'
import { EditDialog } from './EditDialog'
import { Grid } from '.'
import type { GridEdit } from '.'

const pinned = (s: Session): Session => ({ ...s, pinned: true })

describe('Grid: pinned sessions', () => {
  it('draws a pinned session in its own colour and says so to screen readers', () => {
    const [first, ...rest] = demoWeek.sessions
    const html = renderToStaticMarkup(<Grid data={demoData} week={{ sessions: [pinned(first), ...rest] }} />)
    expect(html.match(/tt-session--pinned/g)).toHaveLength(1)
    expect(html).toContain(', fixată')
    expect(html).not.toContain('tt-session__warn')
  })

  it('marks a pinned session that breaks a rule', () => {
    // A.A. is red on Thursday from 16.00.
    const s: Session = { id: 'p', day: 3, start: hm(16), end: hm(17), therapistId: 'aa', childIds: [demoData.children[0].id], pinned: true }
    const html = renderToStaticMarkup(<Grid data={demoData} week={{ sessions: [...demoWeek.sessions, s] }} />)
    expect(html).toContain('tt-session__warn')
    expect(html).toContain(', încalcă reguli')
  })

  it('has a legend entry', () => {
    expect(renderToStaticMarkup(<Legend hasProposal={false} />)).toContain('Fixată manual')
  })
})

const noop: GridEdit = { addSession: () => {}, removeSession: () => {}, unpin: () => {}, setBlocked: () => {} }

describe('Grid: editing', () => {
  it('makes free cells focusable only when editing is on', () => {
    const on = renderToStaticMarkup(<Grid data={demoData} week={demoWeek} edit={noop} />)
    const off = renderToStaticMarkup(<Grid data={demoData} week={demoWeek} />)
    expect(on).toContain('liber')
    expect(on).toMatch(/<td[^>]*tabindex="0"/)
    expect(off).not.toContain('liber')
    expect(off).not.toMatch(/<td[^>]*tabindex="0"/)
  })

  it('offers Eliberează only for a pinned session', () => {
    const s = demoWeek.sessions[0]
    const html = (session: Session) =>
      renderToStaticMarkup(<EditDialog data={demoData} week={demoWeek} target={{ kind: 'session', session }} edit={noop} onClose={() => {}} />)
    expect(html(pinned(s))).toContain('Elimină ședința')
    expect(html(pinned(s))).toContain('Eliberează')
    expect(html(s)).toContain('Elimină ședința')
    expect(html(s)).not.toContain('Eliberează')
  })

  it('offers Deblochează when the range has red slots, else Marchează blocat', () => {
    // L. on Monday is red until 10.00 and free from 10.00 to 11.00.
    const html = (start: number) =>
      renderToStaticMarkup(
        <EditDialog
          data={demoData}
          week={demoWeek}
          target={{ kind: 'slots', therapistId: 'l', day: 0, start, end: start + 60, maxEnd: hm(11) }}
          edit={noop}
          onClose={() => {}}
        />,
      )
    expect(html(hm(8))).toContain('Deblochează')
    expect(html(hm(10))).toContain('Marchează blocat')
    expect(html(hm(10))).toContain('— alegeți un copil —')
    expect(html(hm(10))).toContain('Adaugă ședința')
  })
})

describe('EditDialog: a pinned session that breaks a rule', () => {
  it('lists the broken rules, since phones have no hover card', () => {
    // A.A. is red on Thursday from 16.00.
    const s: Session = { id: 'p', day: 3, start: hm(16), end: hm(17), therapistId: 'aa', childIds: [demoData.children[0].id], pinned: true }
    const week = { sessions: [...demoWeek.sessions, s] }
    const html = renderToStaticMarkup(<EditDialog data={demoData} week={week} target={{ kind: 'session', session: s }} edit={noop} onClose={() => {}} />)
    expect(html).toContain('Încalcă:')
    expect(html).toContain('Timp blocat')
  })
})
