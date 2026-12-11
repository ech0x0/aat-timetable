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

## Check

```sh
npm run typecheck
npm test
```
