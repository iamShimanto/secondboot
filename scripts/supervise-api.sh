#!/bin/bash
# Restart loop for the SecondBoot API. Kept in a FILE (not an inline `bash -c`)
# so this supervisor's own command line does not contain "dist/server.js":
# another project on this shared VM kills processes with `pkill -f
# "dist/server.js"`, which also killed an inline loop whose cmdline contained
# the same string (2026-11-28). The node child still dies on such a kill —
# the loop just brings it back within ~2s.
# Usage: supervise-api.sh <port>
PORT="${1:-4000}"
cd ~/workspace/secondboot/backend
while true; do
  BACKEND_PORT="$PORT" node dist/server.js >> /tmp/sb-backend-manual.log 2>&1
  echo "backend exited $? at $(date -u +%FT%TZ) — restarting" >> /tmp/sb-backend-manual.log
  sleep 2
done
