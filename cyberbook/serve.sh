#!/usr/bin/env bash
# Serve "The Ground Up" locally. The app reads local files, so it must be served
# over http:// (opening index.html directly won't work in most browsers).
set -e
cd "$(dirname "$0")"
PORT="${1:-8000}"
URL="http://localhost:${PORT}"
echo "Serving The Ground Up at ${URL}  (Ctrl+C to stop)"
# Try to open a browser (best effort, ignore failures)
( sleep 1
  if command -v open       >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
  fi ) >/dev/null 2>&1 &
exec python3 -m http.server "$PORT"
