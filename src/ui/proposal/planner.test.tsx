import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import type { Toolbar } from '../toolbar'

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

const { Planner } = await import('.')

afterEach(() => vi.unstubAllGlobals())

describe('Planner', () => {
  it.each(['onGenerate', 'onOptimize'] as const)('%s switches to the Orar tab, where the proposal shows', (action) => {
    vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} })
    renderToStaticMarkup(<Planner />)
    updates.length = 0
    toolbar.props![action]!()
    expect(updates).toContain('orar')
  })
})
