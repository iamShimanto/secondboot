#!/bin/bash
# Live desktop crawl runner: slices of 60 routes with a 60s breather between
# slices (live rate limiter: 600 req/15min per IP). Restarts the local CONNECT
# relay if it died. Appends to .verify-manual/results-live-2026-11-29.jsonl.
# Usage: bash scripts/run-live-batches.sh [start_slice] [end_slice]
cd /home/hatch/workspace/secondboot
LOG=.verify-manual/crawl-live-2026-11-29.log
ensure_relay() {
  if ! ss -ltn 2>/dev/null | grep -q "127.0.0.1:18081"; then
    echo "$(date -u +%H:%M:%S) relay down — restarting" | tee -a "$LOG"
    RELAY_PORT=18081 nohup node scripts/live-proxy-relay.mjs >> /tmp/relay.log 2>&1 &
    sleep 2
  fi
}
ensure_relay
START_SLICE=${1:-0}
END_SLICE=${2:-6}
for s in $(seq "$START_SLICE" "$END_SLICE"); do
  START=$((s * 60))
  END=$((START + 60))
  [ "$END" -gt 376 ] && END=376
  echo "$(date -u +%H:%M:%S) === slice $s: routes [$START..$END) ===" | tee -a "$LOG"
  ensure_relay
  PACE_MS=2500 node scripts/manual-crawl-live.mjs --start "$START" --end "$END" 2>&1 | tee -a "$LOG"
  echo "$(date -u +%H:%M:%S) === slice $s done, lines so far: $(wc -l < .verify-manual/results-live-2026-11-29.jsonl) ===" | tee -a "$LOG"
  if [ "$s" -lt "$END_SLICE" ]; then sleep 60; fi
done
echo "$(date -u +%H:%M:%S) ALL DESKTOP SLICES DONE" | tee -a "$LOG"
