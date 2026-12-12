import { describe, expect, it } from 'vitest'
import { initialState, resetDemo } from './store'
import type { AppState } from './store'
import { recordingUpdater } from './useAppState'
import type { UndoRecord } from './useAppState'

describe('recordingUpdater', () => {
  const discard = (s: AppState): AppState => ({ ...s, proposal: null })

  it('gives the same result when React runs it twice (StrictMode), and records it', () => {
    const rec: Partial<UndoRecord> = {}
    const update = recordingUpdater(discard, rec)
    const s = initialState()
    const a = update(s)
    const b = update(s)
    expect(b).toBe(a)
    expect(rec).toEqual({ before: s, after: a })
    expect(rec.after).toBe(a)
  })

  it('builds on a newer queued state instead of the last rendered one', () => {
    const rec: Partial<UndoRecord> = {}
    const update = recordingUpdater(discard, rec)
    update(initialState())
    const newer = resetDemo('mare')
    const out = update(newer)
    expect(rec.before).toBe(newer)
    expect(out.data).toBe(newer.data)
  })
})
