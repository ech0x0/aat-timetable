#!/bin/sh
# Build this repo and serve it on Void Linux (e.g. a Raspberry Pi) with darkhttpd under runit.
# Run as root from a checkout:  sudo ./deploy/install-void.sh   (PORT=80 to change the port)
# Re-run after `git pull` to update; the service keeps running.
set -eu

PORT=${PORT:-8080}
WWW=/srv/www/aat-timetable
SV=/etc/sv/aat-timetable

[ "$(id -u)" -eq 0 ] || { echo "run as root (sudo/doas)" >&2; exit 1; }
cd "$(dirname "$0")/.."

xbps-install -Sy nodejs darkhttpd

# package.json engines: node >= 22.12
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=12)?0:1)' \
  || { echo "Node.js >= 22.12 required, found $(node -v)" >&2; exit 1; }

# build as the checkout's owner so node_modules/dist are not root-owned
owner=$(stat -c %U .)
home=$(getent passwd "$owner" | cut -d: -f6)
HOME=$home chpst -u "$owner" sh -c 'npm ci && npm run build'

umask 022
mkdir -p "$WWW"
rm -rf "${WWW:?}"/*
cp -r dist/. "$WWW"/

mkdir -p "$SV"
cat > "$SV/run" <<EOF
#!/bin/sh
exec darkhttpd $WWW --port $PORT --no-listing --chroot --uid _darkhttpd --gid _darkhttpd 2>&1
EOF
chmod +x "$SV/run"

if [ -e /var/service/aat-timetable ]; then
  sv restart aat-timetable
else
  ln -s "$SV" /var/service/
fi

echo "Orar AAT: http://$(hostname):$PORT/"
