#!/bin/bash
# Run one crawl batch with a freshly restarted backend (in-memory rate
# limiters reset: 600 req/15min global, 20/15min auth). The frontend stays up.
# Usage: ./scripts/run-crawl-batch.sh <start> <end> [extra crawl args...]
set -e
START="$1"; END="$2"; shift 2 || true
PORT="${SB_BACKEND_PORT:-4000}"
export SB_BACKEND_PORT="$PORT" SB_API_BASE="http://localhost:$PORT"
# SB_NO_RESTART=1 skips the stop/start (small re-runs right after a restart;
# rate limiters still have headroom). Default restarts to reset limiters.
if [ "${SB_NO_RESTART:-0}" != "1" ]; then
~/workspace/secondboot/scripts/stop-secondboot.sh
~/workspace/secondboot/scripts/start-secondboot.sh
fi
# The frontend takes ~10-15s to bind after a restart; poll (don't fail the
# batch on a slow start — `set -e` + a refused curl used to kill the run).
for i in $(seq 1 15); do
  code=$(curl -s -m 5 -o /dev/null -w "%{http_code}" http://localhost:3210/ || echo 000)
  [ "$code" = "200" ] && break
  sleep 2
done
echo "home $code"
# C2: poll the backend readiness endpoint too. The old script only curled it
# once for display — the first batch then crawled against a still-warming
# backend and the early routes failed with transient 401 /auth/me + 500
# /catalog/categories (C2 recrawl batch 0-59: indices 5, 11, 18, 20, 25, 57).
for i in $(seq 1 15); do
  ready=$(curl -s -m 5 -o /dev/null -w "%{http_code}" "http://localhost:$PORT/health/ready" || echo 000)
  [ "$ready" = "200" ] && break
  sleep 2
done
echo "backend ready $ready"
cd ~/workspace/secondboot/frontend
node ../scripts/manual-crawl.mjs --start "$START" --end "$END" "$@"
