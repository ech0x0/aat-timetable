# Orar AAT

Generator automat de orare pentru ședințele de terapie (Asociația Autism Transilvania, Code & Cookies 2026).

A small Node server (`server/index.mjs`, no dependencies) serves the app and keeps the shared timetable in SQLite, so every browser sees the same week. Each browser also keeps a copy in localStorage. Without the server (`npm run dev` or plain static hosting) the app works from localStorage alone, and Excel import/export still moves data between people.

## Run locally

Needs Node.js 22.13 or newer.

```sh
npm install
npm run dev        # http://localhost:5173 (this browser only, no server)
npm run build && npm start   # http://localhost:5173 with the shared database in data/orar.db
```

`npm start` reads `PORT` (5173, the same as `npm run dev`: run one at a time or set `PORT`), `HOST` (0.0.0.0), `DB` (data/orar.db), `ROOT` (dist), `PASSWORD` and `ALLOWED_HOSTS`.

### Shared database

- **With `PASSWORD` set**, the server accepts connections from anywhere and every request needs the password (the browser asks once; any user name works). After 10 wrong passwords an address is refused for 15 minutes, and after 100 wrong passwords from all addresses together everyone is refused for 15 minutes. Over the internet, put HTTPS in front (Caddy: `orar.example.ro { reverse_proxy localhost:5173 }`, with `TRUST_PROXY=1` for the server), or the password travels in clear text.
- **`TRUST_PROXY=1`** says a reverse proxy on the same machine (Caddy, nginx, a tunnel) sets `X-Forwarded-For`: the server then uses the last address in it for the lockout and the local-network check. Set it only when such a proxy is the sole way in, since a client that reaches the server directly over loopback can write that header itself. Without it the header is ignored (the lockout uses the connecting address), and with no `PASSWORD` any request carrying `X-Forwarded-For` or `Forwarded` is refused, so a proxy cannot make internet visitors look local.
- **Without `PASSWORD`**, only the local network can connect: requests from public IP addresses are refused, and so are Host names other than IPs, `localhost`, single-word names and `.local`/`.lan`/`.home.arpa` (list a domain in `ALLOWED_HOSTS` if you need one). Anyone on the network can read and change the timetable.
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
sudo ./deploy/install-void.sh          # http://<pi>:5173/ ; PORT=8081 to change (1024 or higher)
sudo NEW_PASSWORD=1 ./deploy/install-void.sh   # change the password
git pull && sudo ./deploy/install-void.sh   # update
```

It installs `nodejs`, builds, copies the app to `/srv/aat-timetable` and adds the runit service `aat-timetable`, running as the user `_aattimetable`. The first run asks for the password (empty means local network only) and keeps it in `/etc/sv/aat-timetable/password`, readable by root only. The database is `/var/lib/aat-timetable/orar.db` and survives updates. Installs made before the shared database used darkhttpd and `/srv/www/aat-timetable`; those can be removed (`xbps-remove darkhttpd`, `rm -r /srv/www/aat-timetable`).

## Check

```sh
npm run typecheck
npm test
```
