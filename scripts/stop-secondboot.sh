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
# Any next-server still listening on :3210 is an orphan from an older run.
for pid in $(ss -ltnp 2>/dev/null | grep ':3210' | grep -o 'pid=[0-9]*' | cut -d= -f2); do
  kill "$pid" 2>/dev/null
done
sleep 1
echo stopped
