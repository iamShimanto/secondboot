#!/bin/bash
# Restart loop for the SecondBoot frontend (see supervise-api.sh for why this
# lives in a file: an inline `bash -c` cmdline containing "next start" would
# be killed by another project's `pkill -f "next start"`).
# Usage: supervise-web.sh <backend-port>
PORT="${1:-4000}"
cd ~/workspace/secondboot/frontend
while true; do
  API_URL="http://localhost:$PORT" npx next start -p 3210 >> /tmp/sb-frontend-manual.log 2>&1
  echo "frontend exited $? at $(date -u +%FT%TZ) — restarting" >> /tmp/sb-frontend-manual.log
  sleep 2
done
