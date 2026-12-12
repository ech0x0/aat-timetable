// Serves the built app (dist/) and keeps the shared timetable in SQLite, so every browser on the
// local network sees the same state. No dependencies: node:http and node:sqlite (Node >= 22.13).
//   PORT (8080), HOST (0.0.0.0), DB (data/orar.db), ROOT (dist), ALLOWED_HOSTS (extra Host names, comma-separated)
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

/** Saved versions kept for recovery (sqlite3 orar.db 'select ...'); older ones are pruned. */
const KEEP = 100
const MAX_BODY = 10 * 1024 * 1024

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

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE IF NOT EXISTS versions (version INTEGER PRIMARY KEY, saved_at TEXT NOT NULL, state TEXT NOT NULL)')
  return db
}

export function createApp({ db, root, allowedHosts = [] }) {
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
    if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, '{"error":"origin"}')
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

  return async (req, res) => {
    if (!isLocalAddress(req.socket.remoteAddress) || !isLocalHost(req.headers.host, allowedHosts)) return send(res, 403, 'Acces permis doar din rețeaua locală.', 'text/plain; charset=utf-8')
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
  const port = Number(process.env.PORT ?? 8080)
  const host = process.env.HOST ?? '0.0.0.0'
  createServer(createApp({ db, root: process.env.ROOT ?? join(here, '..', 'dist'), allowedHosts })).listen(port, host, () =>
    console.log(`Orar AAT: http://${host}:${port}/`),
  )
}
