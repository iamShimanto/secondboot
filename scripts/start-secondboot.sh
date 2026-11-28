#!/bin/bash
# Start backend + frontend for manual crawl. Writes PID files.
# Each server runs under setsid so stop-secondboot.sh can kill its whole
# process group by PGID. The servers themselves run under supervise-*.sh
# restart loops (see those files: an inline loop's cmdline would be killed
# by another project's `pkill -f "dist/server.js"`).
# Port: SB_BACKEND_PORT (default 4000). On 2026-11-28 the CommerceOS backend
# took :4000 on this shared VM, so the crawl runs on 4001 — the frontend
# proxies /api/v1 to API_URL, so the browser never sees the port.
# NOTE: the /api/v1 rewrite target is baked at BUILD time (routes-manifest.json)
# from API_URL — restarting alone does NOT change it; rebuild with API_URL set
# if the backend port changes.
PORT="${SB_BACKEND_PORT:-4000}"
setsid bash ~/workspace/secondboot/scripts/supervise-api.sh "$PORT" < /dev/null > /dev/null 2>&1 &
echo $! > /tmp/sb-backend-manual.pid
setsid bash ~/workspace/secondboot/scripts/supervise-web.sh "$PORT" < /dev/null > /dev/null 2>&1 &
echo $! > /tmp/sb-frontend-manual.pid
sleep 2
echo "backend pid $(cat /tmp/sb-backend-manual.pid) port $PORT frontend pid $(cat /tmp/sb-frontend-manual.pid)"
