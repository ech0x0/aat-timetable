import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import type { Toolbar } from '../toolbar'
import type { Week } from '../../model'

// Server rendering cannot click, so the toolbar is replaced by one that hands over its props,
// and every state update the planner makes is recorded.
const toolbar: { props?: ComponentProps<typeof Toolbar> } = {}
vi.mock('../toolbar', () => ({ Toolbar: (props: ComponentProps<typeof Toolbar>) => ((toolbar.props = props), null) }))
const updates: unknown[] = []
vi.mock('react', async (importOriginal) => {
  const react = await importOriginal<typeof import('react')>()
  return {
    ...react,
    useState: (init: unknown) => {
      const [value, set] = react.useState(init)
      return [value, (next: unknown) => (updates.push(next), set(next))]
    },
  }
})

// Echilibrează that changes nothing: every session kept. Toasts are recorded instead of shown.
vi.mock('../../engine', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../engine')>()
  return { ...m, balanceWeek: (week: Week) => week.sessions.map((session) => ({ session, status: 'kept', reasons: [] })) }
})
const toasts: unknown[] = []
vi.mock('../toast', () => ({ Toasts: () => null, useToasts: () => ({ toasts: [], show: (t: unknown) => toasts.push(t), dismiss: () => {} }) }))

const { Planner, NOTHING_TO_BALANCE } = await import('.')

afterEach(() => vi.unstubAllGlobals())

describe('Planner', () => {
  it.each(['onGenerate', 'onOptimize'] as const)('%s switches to the Orar tab, where the proposal shows', (action) => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} })
    renderToStaticMarkup(<Planner />)
    updates.length = 0
    toolbar.props![action]!()
    expect(updates).toContain('orar')
  })

  it('says why when Echilibrează changes nothing, and opens no proposal', () => {
    vi.stubGlobal('window', { setTimeout: (f: () => void) => (f(), 0), clearTimeout: () => {} })
    renderToStaticMarkup(<Planner />)
    updates.length = 0
    toasts.length = 0
    toolbar.props!.onBalance!()
    expect(toasts).toEqual([{ text: NOTHING_TO_BALANCE }])
    // No history update: no proposal, no undo step.
    expect(updates.some((u) => typeof u === 'function')).toBe(false)
  })
})
