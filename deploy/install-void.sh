#!/bin/sh
# Build this repo and run it on Void Linux (e.g. a Raspberry Pi) as a Node server under runit.
# The server serves the app and keeps the shared timetable in SQLite (/var/lib/aat-timetable/orar.db).
# With a password it accepts connections from anywhere; without one, only from the local network.
# Run as root from a checkout:  sudo ./deploy/install-void.sh   (PORT=8081 to change the port)
# It asks for the password the first time (empty = local network only); NEW_PASSWORD=1 to change it,
# or PASSWORD=... to set it without a prompt.
# TRUST_PROXY=1 when a reverse proxy on this machine (e.g. Caddy for HTTPS) forwards to it; TRUST_PROXY= turns it off.
# Re-run after `git pull` to update; the service keeps running; the database, password, PORT and
# TRUST_PROXY are kept from the existing service unless given again.
set -eu

APP=/srv/aat-timetable
DATA=/var/lib/aat-timetable
SV=/etc/sv/aat-timetable
PWFILE=$SV/password
# PORT and TRUST_PROXY: the environment wins, else the value kept from the last run, else the default.
[ -n "${PORT+x}" ] || { PORT=$(cat "$SV/port" 2>/dev/null) || PORT=; }
PORT=${PORT:-5173}
[ -n "${TRUST_PROXY+x}" ] || { TRUST_PROXY=$(cat "$SV/trust_proxy" 2>/dev/null) || TRUST_PROXY=; }
USER=_aattimetable

[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo/doas)" >&2; exit 1; }
# The service runs unprivileged, so it cannot bind ports below 1024.
case $PORT in ''|*[!0-9]*) echo "PORT must be a number" >&2; exit 1;; esac
[ "$PORT" -ge 1024 ] || { echo "PORT must be 1024 or higher" >&2; exit 1; }
cd "$(dirname "$0")/.."

xbps-install -Sy nodejs

# package.json engines: node >= 22.13 (built-in node:sqlite)
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || { echo "Node.js >= 22.13 required, found $(node -v)" >&2; exit 1; }

# build as the checkout's owner so node_modules/dist are not root-owned
owner=$(stat -c %U .)
home=$(getent passwd "$owner" | cut -d: -f6)
HOME=$home chpst -u "$owner" sh -c 'npm ci && npm run build'

id "$USER" >/dev/null 2>&1 || useradd -r -s /bin/false -d "$DATA" "$USER"

umask 022
mkdir -p "$APP" "$DATA"
rm -rf "${APP:?}"/*
mkdir -p "$APP/dist" "$APP/server"
cp -r dist/. "$APP/dist/"
cp server/index.mjs "$APP/server/"
chown "$USER:$USER" "$DATA"
chmod 700 "$DATA"

mkdir -p "$SV"
printf '%s' "$PORT" > "$SV/port"
printf '%s' "$TRUST_PROXY" > "$SV/trust_proxy"
if [ ! -f "$PWFILE" ] || [ -n "${NEW_PASSWORD-}" ] || [ -n "${PASSWORD+x}" ]; then
  # PASSWORD=... in the environment skips the prompt (for scripted installs).
  pw=${PASSWORD-}
  if [ -z "${PASSWORD+x}" ]; then
    printf 'Timetable password (empty = local network only): '
    stty -echo 2>/dev/null || true
    read -r pw || pw=
    stty echo 2>/dev/null || true
    echo
  fi
  (umask 077 && printf '%s' "$pw" > "$PWFILE")
fi
chmod 600 "$PWFILE"
[ -s "$PWFILE" ] || echo "No password: the server answers the local network only." >&2

# The password reaches the server through its environment, never its command line (visible in ps).
cat > "$SV/run" <<EOF
#!/bin/sh
PASSWORD=\$(cat $PWFILE)
export PASSWORD PORT=$PORT DB=$DATA/orar.db ROOT=$APP/dist TRUST_PROXY=$TRUST_PROXY
exec chpst -u $USER node $APP/server/index.mjs 2>&1
EOF
chmod +x "$SV/run"

if [ -e /var/service/aat-timetable ]; then
  sv restart aat-timetable
else
  ln -s "$SV" /var/service/
fi

[ -z "$TRUST_PROXY" ] || echo "TRUST_PROXY is on: only a reverse proxy on this machine should reach the server."
echo "Orar AAT: http://$(hostname):$PORT/"
