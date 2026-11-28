#!/bin/bash
# Targeted re-run of the 5 fixable R12 failures after the recordKey fix +
# flow fixes (counts order, adjustments expect, unit4 target, Test confirm).
cd /home/hatch/workspace/secondboot
clean_restart() {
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
clean_restart
START_AT=0 END_AT=45 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r13.log 2>&1
echo "R13_EXIT=$?"
clean_restart
START_AT=45 END_AT=75 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r14.log 2>&1
echo "R14_EXIT=$?"
clean_restart
START_AT=75 END_AT=200 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r15.log 2>&1
echo "R15_EXIT=$?"
for f in .verify-manual/mutation-r13.log .verify-manual/mutation-r14.log .verify-manual/mutation-r15.log; do
  echo "== $f =="; grep "^FAIL" $f | cut -c1-120 || echo "no FAIL lines"
done
