#!/bin/bash
# Stop both servers: kill the whole process GROUP of each setsid leader
# (the pnpm wrapper dies but its next-server child survives a plain kill —
# that orphan kept serving the OLD build on :3210 after restarts).
for f in /tmp/sb-backend-manual.pid /tmp/sb-frontend-manual.pid; do
  if [ -f "$f" ]; then
    pid="$(cat "$f")"
    kill -- "-$pid" 2>/dev/null   # whole group (wrapper + next-server + children)
    kill "$pid" 2>/dev/null      # leader itself, in case it left the group
    rm -f "$f"
  fi
done
sleep 2
# Sweep orphaned supervisor loops from earlier runs: each batch restart
# overwrites the PID files, orphaning the previous supervise-*.sh loops,
# which respawn servers after "stopped" (found 2026-11-28: PIDs 14650/14651
# kept :4001/:3210 alive). The pkill patterns below match only the
# supervisor scripts, never this script's own cmdline.
pkill -f "supervise-api\.sh" 2>/dev/null
pkill -f "supervise-web\.sh" 2>/dev/null
sleep 1
# Any next-server still listening on :3210 is an orphan from an older run.
for pid in $(ss -ltnp 2>/dev/null | grep ':3210' | grep -o 'pid=[0-9]*' | cut -d= -f2); do
  kill "$pid" 2>/dev/null
done
# Same for the backend port (default 4001 for the manual crawl).
for pid in $(ss -ltnp 2>/dev/null | grep ":${SB_BACKEND_PORT:-4001}" | grep -o 'pid=[0-9]*' | cut -d= -f2); do
  kill "$pid" 2>/dev/null
done
sleep 1
echo stopped
