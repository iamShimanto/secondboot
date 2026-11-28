#!/bin/bash
# Mutation-audit C2 — FRESH full re-run (2026-11-29) after the restart wiped
# the dev DB. Phase C's evidence stays untouched: new outputs use
# OUT_SUFFIX=2026-11-29-c2-* and the old mutation-state.json is backed up
# first (mutation-state.pre-c2.json).
# Slices run with a backend restart between them (in-memory rate limiter
# reset) + owner-login after each restart (see MANUAL_TEST.md lesson).
# Usage: bash .verify-manual/run-mutation-chunks-c2.sh 2>&1 | tee .verify-manual/run-mutation-chunks-c2.out
cd /home/hatch/workspace/secondboot
cp .verify-manual/mutation-state.json .verify-manual/mutation-state.pre-c2.json
cp .verify-manual/account-flows.json .verify-manual/account-flows-2026-11-28.json
# Fresh state for slice 1: the old ids point at the wiped pre-restart DB.
rm -f .verify-manual/mutation-state.json

restart() {
  ./scripts/stop-secondboot.sh
  sleep 3
  for pid in $(ss -ltnp 2>/dev/null | grep -E ':3210|:4001' | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do kill "$pid" 2>/dev/null; done
  sleep 2
  if ss -ltn 2>/dev/null | grep -qE ':3210|:4001'; then echo "PORTS STILL BUSY"; ss -ltnp 2>/dev/null | grep -E ':3210|:4001'; exit 1; fi
  SB_BACKEND_PORT=4001 ./scripts/start-secondboot.sh
  for i in $(seq 1 30); do
    code=$(curl -s -m 5 -o /dev/null -w "%{http_code}" http://localhost:3210/ || echo 000)
    [ "$code" = "200" ] && break
    sleep 2
  done
  for i in $(seq 1 30); do
    curl -s -m 5 http://localhost:4001/health/live >/dev/null 2>&1 && break
    sleep 2
  done
  curl -s http://localhost:4001/health/ready; echo
  node scripts/owner-login.mjs 2>&1 | tail -n 2
}

restart
START_AT=0 END_AT=45 RESUME=1 OUT_SUFFIX=2026-11-29-c2-0-45 node scripts/mutation-flows.mjs > .verify-manual/mutation-r16.log 2>&1
echo "R16_EXIT=$?"
restart
START_AT=45 END_AT=75 RESUME=1 OUT_SUFFIX=2026-11-29-c2-45-75 node scripts/mutation-flows.mjs > .verify-manual/mutation-r17.log 2>&1
echo "R17_EXIT=$?"
restart
START_AT=75 END_AT=200 RESUME=1 OUT_SUFFIX=2026-11-29-c2-75-200 node scripts/mutation-flows.mjs > .verify-manual/mutation-r18.log 2>&1
echo "R18_EXIT=$?"
for f in .verify-manual/mutation-r16.log .verify-manual/mutation-r17.log .verify-manual/mutation-r18.log; do
  echo "== $f =="; grep -c "^PASS" $f; grep "^FAIL" $f | cut -c1-160 || echo "no FAIL lines"
done
