import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../../model'
import type { Session } from '../../model'
import { Legend } from '../legend'
import { Grid } from '.'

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
