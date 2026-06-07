#!/usr/bin/env bash
# macOS double-click launcher. Right-click → Open the first time to clear Gatekeeper.
cd "$(dirname "$0")"
exec ./serve.sh 8000
