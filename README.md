# Orar AAT

Generator automat de orare pentru ședințele de terapie (Asociația Autism Transilvania, Code & Cookies 2026).

A small Node server (`server/index.mjs`, no dependencies) serves the app and keeps the shared timetable in SQLite, so every browser on the local network sees the same week. Each browser also keeps a copy in localStorage. Without the server (`npm run dev` or plain static hosting) the app works from localStorage alone, and Excel import/export still moves data between people.

## Run locally

Needs Node.js 22.13 or newer.

```sh
npm install
npm run dev        # http://localhost:5173 (this browser only, no server)
npm run build && npm start   # http://localhost:8080 with the shared database in data/orar.db
```

`npm start` reads `PORT` (8080), `HOST` (0.0.0.0), `DB` (data/orar.db), `ROOT` (dist) and `ALLOWED_HOSTS`.

### Shared database

- **Local network only, no password.** The server refuses requests from public IP addresses, and Host names other than IPs, `localhost`, single-word names and `.local`/`.lan`/`.home.arpa` (list a domain in `ALLOWED_HOSTS` if you need one). Anyone on the network can read and change the timetable. Do not forward the port or put it behind a public proxy without adding a login first.
- **Two people editing at once:** each save names the version it was based on. If someone else saved first, the server refuses it and the app says to reload; nothing is overwritten.
- **History:** the last 100 saved versions are kept in the `versions` table. To restore one: `sqlite3 orar.db "select version, saved_at from versions"`, then insert the old `state` again as a new, higher version.

## Build and host

```sh
npm run build      # static site in dist/
```

`dist/` is plain static files (about 1 MB). Served by `npm start` it uses the shared database. Copied to any other web server (nginx, Caddy, or `python3 -m http.server -d dist`) it still works, with each browser keeping its own data.

### Raspberry Pi / Void Linux

From a clone on the Pi:

```sh
sudo ./deploy/install-void.sh          # http://<pi>:8080/ ; PORT=8081 to change (1024 or higher)
git pull && sudo ./deploy/install-void.sh   # update
```

It installs `nodejs`, builds, copies the app to `/srv/aat-timetable` and adds the runit service `aat-timetable`, running as the user `_aattimetable`. The database is `/var/lib/aat-timetable/orar.db` and survives updates. Installs made before the shared database used darkhttpd and `/srv/www/aat-timetable`; those can be removed (`xbps-remove darkhttpd`, `rm -r /srv/www/aat-timetable`).

## Check

```sh
npm run typecheck
npm test
```
