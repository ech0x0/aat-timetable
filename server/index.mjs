// Serves the built app (dist/) and keeps the shared timetable in SQLite, so every browser sees the
// same state. No dependencies: node:http and node:sqlite (Node >= 22.13).
// With PASSWORD set, anyone who knows it can connect from anywhere (HTTP Basic auth, any user name);
// without it, only the local network can.
//   PORT (5173), HOST (0.0.0.0), DB (data/orar.db), ROOT (dist), PASSWORD, ALLOWED_HOSTS (extra Host names, comma-separated),
//   TRUST_PROXY (1 = a reverse proxy on this machine sets X-Forwarded-For; without it forwarded requests are not trusted),
//   OPEN (1 = open the default browser once listening, or on the running instance when the port is taken)
import { spawn } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

/** Saved versions kept for recovery (sqlite3 orar.db 'select ...'); older ones are pruned. */
const KEEP = 100
const MAX_BODY = 10 * 1024 * 1024
/** Wrong passwords allowed per address before it is refused for LOCKOUT_MS. */
const MAX_FAILURES = 10
const LOCKOUT_MS = 15 * 60 * 1000
/** Addresses with recent wrong passwords kept at most; past it the oldest is forgotten (no global lockout: it would shut out the coordinator too). */
const MAX_TRACKED = 10_000

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
}

/** Loopback, private and link-local addresses: the server answers the local network only. */
export function isLocalAddress(ip = '') {
    const v4 = ip.replace(/^::ffff:/i, '')
    return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v4) || ip === '::1' || /^(f[cd]|fe[89ab])/i.test(ip)
}

/**
 * Host names a local browser uses: IPs, localhost, single-label names and local suffixes. Refusing
 * the rest stops DNS rebinding (a public site pointing its name at this server).
 * shortcut: a real domain must be listed in ALLOWED_HOSTS; add a password before exposing it beyond the LAN.
 */
export function isLocalHost(host = '', extra = []) {
    const name = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase()
    return extra.includes(name) || name === 'localhost' || /^[\d.]+$/.test(name) || name.includes(':') ||
        !name.includes('.') || /\.(local|lan|home\.arpa|internal)$/.test(name)
}

const sha = (s) => createHash('sha256').update(s).digest()

/** Whether a Basic Authorization header carries `password` (the user name is ignored). */
export function hasPassword(header = '', password) {
    const m = /^Basic\s+(\S+)$/i.exec(header)
    if (!m) return false
    const decoded = Buffer.from(m[1], 'base64').toString('utf8')
    const given = decoded.slice(decoded.indexOf(':') + 1)
    return decoded.includes(':') && timingSafeEqual(sha(given), sha(password))
}

/**
 * The client's address: the socket peer, or with trustProxy the address a proxy on this machine appended
 * to X-Forwarded-For. Null when the request names a forwarding proxy that is not trusted.
 */
function clientAddress(req, trustProxy) {
    const ip = req.socket.remoteAddress ?? ''
    const xff = req.headers['x-forwarded-for']
    if (xff === undefined && req.headers.forwarded === undefined) return ip
    const loopback = /^(127\.|::1$|::ffff:127\.)/.test(ip)
    return trustProxy && loopback && typeof xff === 'string' ? xff.split(',').at(-1).trim() : null
}

export function openDb(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    const db = new DatabaseSync(path)
    db.exec('CREATE TABLE IF NOT EXISTS versions (version INTEGER PRIMARY KEY, saved_at TEXT NOT NULL, state TEXT NOT NULL)')
    return db
}

export function createApp({ db, root, allowedHosts = [], password = '', trustProxy = false, now = Date.now }) {
    /** Recent wrong passwords per address: count and the time of the first one in the window. */
    const failures = new Map()
    const latest = db.prepare('SELECT version, state FROM versions ORDER BY version DESC LIMIT 1')
    const insert = db.prepare('INSERT INTO versions (version, saved_at, state) VALUES (?, ?, ?)')
    const prune = db.prepare('DELETE FROM versions WHERE version <= ?')
    const rootDir = resolve(root)

    const send = (res, status, body, type = 'application/json') => {
        res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' })
        res.end(body)
    }

    function readBody(req) {
        return new Promise((ok, fail) => {
            const chunks = []
            let size = 0
            req.on('data', (c) => {
                size += c.length
                if (size > MAX_BODY) fail(new Error('too large')), req.destroy()
                else chunks.push(c)
            })
            req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')))
            req.on('error', fail)
        })
    }

    async function api(req, res) {
        // A PUT with a JSON body needs a CORS preflight this server never grants, so other sites cannot write;
        // the Origin check covers browsers that send it anyway.
        const origin = req.headers.origin
        // "null" (sandboxed frames, file:// pages) is no URL: refused like any other foreign origin.
        if (origin && URL.parse(origin)?.host !== req.headers.host) return send(res, 403, '{"error":"origin"}')
        const row = latest.get()
        const current = row ? Number(row.version) : 0
        if (req.method === 'GET') return send(res, 200, row ? `{"version":${current},"state":${row.state}}` : '{"version":0,"state":null}')
        if (req.method !== 'PUT') return send(res, 405, '{"error":"method"}')
        if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 415, '{"error":"type"}')

        let body
        try {
            body = JSON.parse(await readBody(req))
        } catch {
            return send(res, 400, '{"error":"body"}')
        }
        const { version, state } = body ?? {}
        if (!Number.isInteger(version) || !state || typeof state !== 'object' || Array.isArray(state)) return send(res, 400, '{"error":"body"}')
        // Someone else saved since this browser loaded: refuse rather than overwrite their work.
        if (version !== current) return send(res, 409, JSON.stringify({ version: current }))
        const next = current + 1
        db.exec('BEGIN')
        try {
            insert.run(next, new Date().toISOString(), JSON.stringify(state))
            prune.run(next - KEEP)
            db.exec('COMMIT')
        } catch (e) {
            db.exec('ROLLBACK')
            throw e
        }
        send(res, 200, JSON.stringify({ version: next }))
    }

    function file(req, res) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Metodă nepermisă', 'text/plain; charset=utf-8')
        let path
        try {
            path = resolve(rootDir, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname))
        } catch {
            return send(res, 400, 'Cerere invalidă', 'text/plain; charset=utf-8')
        }
        if (path !== rootDir && !path.startsWith(rootDir + sep)) return send(res, 404, 'Negăsit', 'text/plain; charset=utf-8')
        try {
            if (statSync(path).isDirectory()) path = join(path, 'index.html')
            const body = readFileSync(path)
            res.writeHead(200, {
                'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': path.endsWith('.html') ? 'no-cache' : 'public, max-age=3600',
            })
            res.end(req.method === 'HEAD' ? undefined : body)
        } catch {
            send(res, 404, 'Negăsit', 'text/plain; charset=utf-8')
        }
    }

    /** True when the request may go on; otherwise the refusal is already sent. */
    function admit(req, res) {
        const client = clientAddress(req, trustProxy)
        if (!password) {
            // Behind an untrusted proxy every client would look local, so fail closed.
            if (client === null) {
                send(res, 403, 'Acces refuzat: cererea vine printr-un proxy. Setați o parolă sau TRUST_PROXY=1.', 'text/plain; charset=utf-8')
                return false
            }
            if (isLocalAddress(client) && isLocalHost(req.headers.host, allowedHosts)) return true
            send(res, 403, 'Acces permis doar din rețeaua locală.', 'text/plain; charset=utf-8')
            return false
        }
        const ip = client ?? req.socket.remoteAddress ?? ''
        for (const [key, f] of failures) if (now() - f.since > LOCKOUT_MS) failures.delete(key)
        if ((failures.get(ip)?.count ?? 0) >= MAX_FAILURES) {
            send(res, 429, 'Prea multe parole greșite. Încercați din nou peste 15 minute.', 'text/plain; charset=utf-8')
            return false
        }
        const auth = req.headers.authorization
        if (hasPassword(auth, password)) return true
        // A request without credentials is the browser asking for the prompt, not a guess.
        if (auth) {
            const count = (failures.get(ip)?.count ?? 0) + 1
            // The lockout runs for LOCKOUT_MS from the last allowed guess, not from the first one.
            failures.set(ip, { count, since: count >= MAX_FAILURES ? now() : (failures.get(ip)?.since ?? now()) })
            if (failures.size > MAX_TRACKED) failures.delete(failures.keys().next().value)
        }
        res.setHeader('WWW-Authenticate', 'Basic realm="Orar AAT", charset="UTF-8"')
        send(res, 401, 'Este nevoie de parola orarului.', 'text/plain; charset=utf-8')
        return false
    }

    return async (req, res) => {
        if (!admit(req, res)) return
        try {
            // The app may be served from a subfolder, so the API is matched by its last segments.
            if (/\/api\/state$/.test(new URL(req.url, 'http://x').pathname)) await api(req, res)
            else file(req, res)
        } catch (e) {
            console.error(e)
            if (!res.headersSent) send(res, 500, '{"error":"server"}')
            else res.end()
        }
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const here = dirname(fileURLToPath(import.meta.url))
    const db = openDb(process.env.DB ?? join(here, '..', 'data', 'orar.db'))
    const allowedHosts = (process.env.ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
    const password = process.env.PASSWORD ?? ''
    const trustProxy = process.env.TRUST_PROXY === '1'
    const port = Number(process.env.PORT ?? 5173)
    const host = process.env.HOST ?? '0.0.0.0'
    const url = `http://localhost:${port}/`
    const server = createServer(createApp({ db, root: process.env.ROOT ?? join(here, '..', 'dist'), allowedHosts, password, trustProxy }))
    // shortcut: whatever holds the port is taken to be another Orar AAT; check /api/state if that ever misleads.
    server.on('error', (e) => {
        if (e.code !== 'EADDRINUSE') throw e
        console.log(`Orarul rulează deja la ${url} (portul ${port} este ocupat).${process.env.OPEN === '1' ? ' Se deschide în browser.' : ''}`)
        openBrowser(url)
    })
    server.listen(port, host, () => {
        console.log(`Orar AAT: http://${host}:${port}/ (${password ? 'cu parolă, din orice rețea' : 'fără parolă, doar rețeaua locală'})`)
        openBrowser(url)
    })
}

/** With OPEN=1 (the portable launchers) opens `url` in the default browser; failing to is not an error. */
function openBrowser(url) {
    if (process.env.OPEN !== '1') return
    const win = process.platform === 'win32'
    // Detached on Linux so closing the terminal window does not take the browser with it, and unref'd since
    // xdg-open may wait for the browser. `start` returns at once, and Node waits for it so it is not cut short.
    const child = spawn(win ? 'cmd' : 'xdg-open', win ? ['/c', 'start', '', url] : [url], { stdio: 'ignore', detached: !win, windowsHide: true })
    child.on('error', () => {})
    if (!win) child.unref()
}
