#!/usr/bin/env bash
# Run the Cellarbook end-to-end suite against a local static server.
#   wine-cellar/tests/e2e/run.sh                 # all *.e2e.cjs files
#   wine-cellar/tests/e2e/run.sh drink.e2e.cjs   # just some files
#   PORT=9000 E2E_SDK=stub E2E_SLOW=1 wine-cellar/tests/e2e/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$(cd "$HERE/../.." && pwd)"
PORT="${PORT:-8812}"

port_busy() { python3 -c "import socket,sys; s=socket.socket(); sys.exit(0 if s.connect_ex(('127.0.0.1',$1))==0 else 1)"; }
if port_busy "$PORT"; then
  NEW="$(python3 -c "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1])")"
  echo "Port $PORT is busy, using $NEW" >&2
  PORT="$NEW"
fi

python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$APP" >/dev/null 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true; wait "$SERVER" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 50); do
  curl -sf "http://127.0.0.1:$PORT/index.html" >/dev/null 2>&1 && break
  sleep 0.1
done

if [ "$#" -gt 0 ]; then
  FILES=(); for f in "$@"; do [ -f "$f" ] && FILES+=("$f") || FILES+=("$HERE/$f"); done
else
  FILES=("$HERE"/*.e2e.cjs)
fi
BASE_URL="http://127.0.0.1:$PORT" node --test "${FILES[@]}"
