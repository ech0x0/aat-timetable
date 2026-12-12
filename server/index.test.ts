import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module, run by node directly
import { createApp, isLocalAddress, isLocalHost, openDb } from './index.mjs'

describe('server', () => {
  const server = createServer(createApp({ db: openDb(':memory:'), root: new URL('../public', import.meta.url).pathname }))
  let base = ''
  beforeAll(() => new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok())))
  beforeAll(() => {
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise((ok) => server.close(ok)))
  const put = (version: unknown, state: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/api/state`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ version, state }) })

  it('starts empty, saves, and refuses a save based on an old version', async () => {
    expect(await (await fetch(`${base}/api/state`)).json()).toEqual({ version: 0, state: null })
    expect(await (await put(0, { a: 1 })).json()).toEqual({ version: 1 })
    expect(await (await put(1, { a: 2 })).json()).toEqual({ version: 2 })
    const stale = await put(1, { a: 3 })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ version: 2 })
    expect(await (await fetch(`${base}/sub/folder/api/state`)).json()).toEqual({ version: 2, state: { a: 2 } })
  })

  it('rejects bad bodies, other sites and paths outside the app folder', async () => {
    expect((await put(2, [1])).status).toBe(400)
    expect((await put('2', { a: 1 })).status).toBe(400)
    expect((await fetch(`${base}/api/state`, { method: 'PUT', body: '{}' })).status).toBe(415)
    expect((await put(2, { a: 1 }, { Origin: 'http://evil.example' })).status).toBe(403)
    expect((await fetch(`${base}/%2e%2e/package.json`)).status).toBe(404)
    expect((await fetch(`${base}/logo-64.png`)).headers.get('content-type')).toBe('image/png')
  })

  it('answers the local network only', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:192.168.1.20', '10.0.0.5', '172.16.0.1', 'fe80::1', 'fd00::2']) expect(isLocalAddress(ip)).toBe(true)
    for (const ip of ['8.8.8.8', '::ffff:1.2.3.4', '172.32.0.1', '2001:db8::1', undefined]) expect(isLocalAddress(ip)).toBe(false)
    for (const h of ['localhost:8080', '192.168.1.20:8080', 'raspberrypi:8080', 'pi.local', '[::1]:8080']) expect(isLocalHost(h)).toBe(true)
    expect(isLocalHost('evil.example.com')).toBe(false)
    expect(isLocalHost('orar.example.ro', ['orar.example.ro'])).toBe(true)
  })
})
