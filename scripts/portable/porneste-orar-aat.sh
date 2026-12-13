#!/bin/sh
# Starts Orar AAT with the bundled Node in this window; closing the window stops it.
# Data lives in date/orar.db next to this script. PORT overrides 5173.
cd "$(dirname "$0")" || exit 1
# Double-clicked from a file manager there is no terminal: reopen in one so the server can be seen and closed.
# shortcut: tries a few common terminals; add yours to the list if none of them is installed.
if [ ! -t 1 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    for t in x-terminal-emulator konsole xfce4-terminal xterm; do
        command -v "$t" >/dev/null 2>&1 && exec "$t" -e "$PWD/porneste-orar-aat.sh"
    done
fi
export DB="$PWD/date/orar.db" OPEN=1 PORT="${PORT:-5173}"
echo "Orarul rulează la http://localhost:$PORT. Închideți această fereastră ca să-l opriți."
exec ./node/node app/server/index.mjs
