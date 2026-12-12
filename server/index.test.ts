import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module, run by node directly
import { createApp, hasPassword, isLocalAddress, isLocalHost, openDb } from './index.mjs'

const root = new URL('../public', import.meta.url).pathname
const basic = (pw: string) => `Basic ${Buffer.from(`orice:${pw}`).toString('base64')}`

/** Starts an app on a free loopback port for the current describe block; `get` fetches /api/state. */
function serve(options: Record<string, unknown>) {
    const server = createServer(createApp({ db: openDb(':memory:'), root, ...options }))
    let base = ''
    beforeAll(() => new Promise<void>((ok) => server.listen(0, '127.0.0.1', () => ok())))
    beforeAll(() => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })
    afterAll(() => new Promise((ok) => server.close(ok)))
    return (headers: Record<string, string> = {}) => fetch(`${base}/api/state`, { headers })
}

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
        for (const h of ['localhost:5173', '192.168.1.20:5173', 'raspberrypi:5173', 'pi.local', '[::1]:5173']) expect(isLocalHost(h)).toBe(true)
        expect(isLocalHost('evil.example.com')).toBe(false)
        expect(isLocalHost('orar.example.ro', ['orar.example.ro'])).toBe(true)
    })
})

describe('server with a password', () => {
    let clock = 0
    const get = serve({ password: 'parolă lungă', now: () => clock })

    it('asks for the password, then accepts any host name with it', async () => {
        const r = await get()
        expect(r.status).toBe(401)
        expect(r.headers.get('www-authenticate')).toContain('Basic')
        expect((await get({ Authorization: basic('parolă lungă'), Host: 'orar.example.ro' })).status).toBe(200)
    })

    it('ignores X-Forwarded-For without TRUST_PROXY, so a client cannot dodge the lockout', async () => {
        for (let i = 0; i < 10; i++) expect((await get({ 'X-Forwarded-For': `203.0.113.${i}`, Authorization: basic('greșit') })).status).toBe(401)
        expect((await get({ 'X-Forwarded-For': '203.0.113.99', Authorization: basic('parolă lungă') })).status).toBe(429)
        clock += 15 * 60 * 1000 + 1
        expect((await get({ Authorization: basic('parolă lungă') })).status).toBe(200)
    })

    it('checks the password exactly', () => {
        expect(hasPassword(basic('parolă lungă'), 'parolă lungă')).toBe(true)
        expect(hasPassword(`Basic ${Buffer.from('fără-două-puncte').toString('base64')}`, 'fără-două-puncte')).toBe(false)
        expect(hasPassword(basic('parolă lung'), 'parolă lungă')).toBe(false)
        expect(hasPassword(undefined, 'x')).toBe(false)
    })
})

describe('server without a password, reached through a proxy', () => {
    const direct = serve({})
    const proxied = serve({ trustProxy: true })

    it('refuses forwarded requests unless TRUST_PROXY is set', async () => {
        expect((await direct()).status).toBe(200)
        expect((await direct({ 'X-Forwarded-For': '192.168.1.5' })).status).toBe(403)
        expect((await direct({ Forwarded: 'for=192.168.1.5' })).status).toBe(403)
    })

    it('with TRUST_PROXY, judges the forwarded client address', async () => {
        expect((await proxied({ 'X-Forwarded-For': '192.168.1.5' })).status).toBe(200)
        // The proxy appends the real peer; an address the client wrote before it does not count.
        expect((await proxied({ 'X-Forwarded-For': '192.168.1.5, 203.0.113.9' })).status).toBe(403)
        expect((await proxied({ Forwarded: 'for=192.168.1.5' })).status).toBe(403)
    })
})

describe('server with a password behind a trusted proxy', () => {
    let clock = 0
    const get = serve({ password: 'parolă lungă', trustProxy: true, now: () => clock })
    const from = (ip: string, pw: string) => get({ 'X-Forwarded-For': ip, Authorization: basic(pw) })

    it('refuses an address for 15 minutes after 10 wrong passwords', async () => {
        for (let i = 0; i < 10; i++) expect((await from('203.0.113.9', 'greșit')).status).toBe(401)
        expect((await from('203.0.113.9', 'parolă lungă')).status).toBe(429)
        // Another address is not affected.
        expect((await from('203.0.113.10', 'parolă lungă')).status).toBe(200)
        clock += 15 * 60 * 1000 + 1
        expect((await from('203.0.113.9', 'parolă lungă')).status).toBe(200)
    })

    it('refuses everyone for 15 minutes after 100 wrong passwords from many addresses', async () => {
        for (let a = 0; a < 10; a++) for (let i = 0; i < 10; i++) expect((await from(`198.51.100.${a}`, 'greșit')).status).toBe(401)
        expect((await from('203.0.113.50', 'parolă lungă')).status).toBe(429)
        clock += 15 * 60 * 1000 + 1
        expect((await from('203.0.113.50', 'parolă lungă')).status).toBe(200)
    })
})
