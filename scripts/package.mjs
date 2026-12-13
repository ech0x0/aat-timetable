// Builds the portable release (M13) after `npm run build`: release/orar-aat-<target>.zip or .tar.gz, each
// holding the official Node runtime (binary and LICENSE), app/server/index.mjs, app/dist/, a launcher and
// CITEȘTE-MĂ.txt. Node downloads are cached in .cache/node/ and checked against the release's SHASUMS256.txt.
// Needs the system unzip, tar and xz.
import archiver from 'archiver'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The Node runtime shipped in every package: a v24 LTS release. */
const NODE = 'v24.24.0'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cache = join(root, '.cache', 'node')
const release = join(root, 'release')
const portable = join(root, 'scripts', 'portable')

const TARGETS = [
    { node: `node-${NODE}-win-x64.zip`, out: 'orar-aat-windows-x64.zip', launcher: 'Pornește Orar AAT.bat' },
    { node: `node-${NODE}-linux-x64.tar.xz`, out: 'orar-aat-linux-x64.tar.gz', launcher: 'porneste-orar-aat.sh' },
    { node: `node-${NODE}-linux-arm64.tar.xz`, out: 'orar-aat-linux-arm64.tar.gz', launcher: 'porneste-orar-aat.sh' },
]

/** The cached copy of a file from this Node release, downloaded the first time. */
async function download(file) {
    const path = join(cache, file)
    if (existsSync(path)) return path
    console.log(`Downloading ${file}`)
    const res = await fetch(`https://nodejs.org/dist/${NODE}/${file}`)
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
    writeFileSync(path + '.part', Buffer.from(await res.arrayBuffer()))
    renameSync(path + '.part', path)
    return path
}

if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('dist/ is missing: run npm run build first')
mkdirSync(cache, { recursive: true })
writeFileSync(join(cache, '.gitignore'), '*\n')
mkdirSync(release, { recursive: true })
const sums = readFileSync(await download('SHASUMS256.txt'), 'utf8')

for (const t of TARGETS) {
    const archive = await download(t.node)
    const expected = sums.split('\n').find((line) => line.endsWith(`  ${t.node}`))?.slice(0, 64)
    const actual = createHash('sha256').update(readFileSync(archive)).digest('hex')
    if (actual !== expected) {
        rmSync(archive)
        throw new Error(`${t.node}: SHA-256 ${actual} does not match SHASUMS256.txt (${expected ?? 'not listed'}); removed from the cache`)
    }

    const stage = join(release, 'stage')
    const app = join(stage, 'orar-aat')
    rmSync(stage, { recursive: true, force: true })
    mkdirSync(join(app, 'node'), { recursive: true })
    mkdirSync(join(app, 'app', 'server'), { recursive: true })
    const top = t.node.replace(/\.(zip|tar\.xz)$/, '')
    const windows = t.node.endsWith('.zip')
    if (windows) execFileSync('unzip', ['-qj', archive, `${top}/node.exe`, `${top}/LICENSE`, '-d', join(app, 'node')])
    else {
        execFileSync('tar', ['-xJf', archive, '-C', join(app, 'node'), '--strip-components=2', `${top}/bin/node`])
        execFileSync('tar', ['-xJf', archive, '-C', join(app, 'node'), '--strip-components=1', `${top}/LICENSE`])
    }
    cpSync(join(root, 'server', 'index.mjs'), join(app, 'app', 'server', 'index.mjs'))
    cpSync(join(root, 'dist'), join(app, 'app', 'dist'), { recursive: true })
    cpSync(join(portable, 'CITEȘTE-MĂ.txt'), join(app, 'CITEȘTE-MĂ.txt'))
    const launcher = readFileSync(join(portable, t.launcher), 'utf8')
    // cmd.exe misreads batch files with bare LF line ends.
    writeFileSync(join(app, t.launcher), windows ? launcher.replace(/\r?\n/g, '\r\n') : launcher)
    chmodSync(join(app, t.launcher), 0o755)

    const out = join(release, t.out)
    if (windows) {
        // archiver marks non-ASCII names as UTF-8, so Windows shows „Pornește” right; Info-ZIP's zip may not.
        const zip = archiver('zip')
        const done = once(zip.pipe(createWriteStream(out)), 'close')
        await zip.directory(app, 'orar-aat').finalize()
        await done
    } else execFileSync('tar', ['-czf', out, '--owner=0', '--group=0', '--numeric-owner', '-C', stage, 'orar-aat'])
    rmSync(stage, { recursive: true, force: true })
    console.log(`${t.out}: ${(statSync(out).size / 1024 / 1024).toFixed(1)} MiB`)
}
