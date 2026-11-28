#!/bin/bash
# Clean re-run of all three mutation slices after the actionFlow wait fix,
# the defensive CSRF fix, and the reconcile-expect fix. Verifies a single
# next-server holds :3210 before starting (EADDRINUSE loop guard).
cd /home/hatch/workspace/secondboot
clean_restart() {
  ./scripts/stop-secondboot.sh
  sleep 3
  # Kill any orphaned next-server / backend survivors the group kill missed.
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
START_AT=0 END_AT=45 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r10.log 2>&1
echo "R10_EXIT=$?"
clean_restart
START_AT=45 END_AT=75 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r11.log 2>&1
echo "R11_EXIT=$?"
clean_restart
START_AT=75 END_AT=200 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r12.log 2>&1
echo "R12_EXIT=$?"
for f in .verify-manual/mutation-r10.log .verify-manual/mutation-r11.log .verify-manual/mutation-r12.log; do
  echo "== $f =="; grep -c "^PASS" $f; grep "^FAIL" $f || echo "no FAIL lines"
done
