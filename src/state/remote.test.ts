import { describe, expect, it } from 'vitest'
import { remoteSaver } from './remote'
import type { Put, SyncStatus } from './remote'

const tick = () => new Promise((ok) => setTimeout(ok, 0))

describe('remoteSaver', () => {
  it('sends one state at a time, skips the loaded one, and sends only the newest after a wait', async () => {
    const sent: [number, unknown][] = []
    let release = () => {}
    const put: Put = (v, s) => new Promise((ok) => {
      sent.push([v, s])
      release = () => ok(v + 1)
    })
    const statuses: SyncStatus[] = []
    const saver = remoteSaver(put, (s) => statuses.push(s))
    const loaded = {}
    saver.loaded(4, loaded)
    saver.save(loaded)
    expect(sent).toEqual([])
    const [a, b, c] = [{ a: 1 }, { b: 1 }, { c: 1 }]
    saver.save(a)
    saver.save(b)
    saver.save(c)
    release()
    await tick()
    release()
    await tick()
    expect(sent).toEqual([[4, a], [5, c]])
    expect(statuses).toEqual(['synced', 'synced'])
  })

  it('stops after a conflict and retries after the server was unreachable', async () => {
    const answers: ('conflict' | 'offline' | number)[] = ['offline', 1, 'conflict']
    const sent: unknown[] = []
    const statuses: SyncStatus[] = []
    const saver = remoteSaver(async (_, s) => (sent.push(s), answers.shift()!), (s) => statuses.push(s))
    saver.save('x')
    await tick()
    saver.save('y')
    await tick()
    saver.save('z')
    await tick()
    saver.save('w')
    await tick()
    expect(sent).toEqual(['x', 'y', 'z'])
    expect(statuses).toEqual(['offline', 'synced', 'conflict'])
  })
})
