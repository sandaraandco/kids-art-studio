#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"

DEV_QUERY=""
if [[ "${1:-}" == "--dev" ]]; then
  DEV_QUERY="?dev=1"
fi

cd "$APP_DIR"
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!

cleanup() {
  kill "$SERVER_PID" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

URL="http://127.0.0.1:${PORT}/${DEV_QUERY}"

# Wait briefly for local server readiness
for _ in $(seq 1 20); do
  if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${PORT}/index.html')" >/dev/null 2>&1; then
    break
  fi
  sleep 0.1
done

USER_DATA_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/kids-art-studio-profile"
mkdir -p "$USER_DATA_DIR"

OZONE_FLAG=()
if [[ "${XDG_SESSION_TYPE:-}" == "wayland" || -n "${WAYLAND_DISPLAY:-}" ]]; then
  OZONE_FLAG=(--ozone-platform=x11)
fi

if command -v google-chrome >/dev/null 2>&1; then
  google-chrome "${OZONE_FLAG[@]}" --app="$URL" --user-data-dir="$USER_DATA_DIR" --class=KidsArtStudio --no-first-run >/dev/null 2>&1
elif command -v chromium >/dev/null 2>&1; then
  chromium "${OZONE_FLAG[@]}" --app="$URL" --user-data-dir="$USER_DATA_DIR" --class=KidsArtStudio --no-first-run >/dev/null 2>&1
elif command -v chromium-browser >/dev/null 2>&1; then
  chromium-browser "${OZONE_FLAG[@]}" --app="$URL" --user-data-dir="$USER_DATA_DIR" --class=KidsArtStudio --no-first-run >/dev/null 2>&1
else
  xdg-open "$URL"
  wait "$SERVER_PID"
fi
