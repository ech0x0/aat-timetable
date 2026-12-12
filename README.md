# Orar AAT

Generator automat de orare pentru ședințele de terapie (Asociația Autism Transilvania, Code & Cookies 2026).

Runs fully in the browser: no backend, no database, no configuration. Data is kept in the browser's localStorage and moved between people through Excel import/export.

## Run locally

Needs Node.js 22.12 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

## Build and host

```sh
npm run build      # static site in dist/
```

`dist/` is plain static files (about 1 MB). Copy it to any web server (nginx, Caddy, or `python3 -m http.server -d dist`), at the domain root or in a subfolder. The server needs no Node.js.

### Raspberry Pi / Void Linux

From a clone on the Pi:

```sh
sudo ./deploy/install-void.sh          # http://<pi>:8080/ ; PORT=80 to change
git pull && sudo ./deploy/install-void.sh   # update
```

It installs `nodejs` and `darkhttpd`, builds, copies `dist/` to `/srv/www/aat-timetable` and adds the runit service `aat-timetable`.

## Check

```sh
npm run typecheck
npm test
```
