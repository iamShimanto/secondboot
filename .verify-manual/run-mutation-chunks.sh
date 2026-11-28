#!/bin/bash
# Mutation-flow re-runs. Logs live under .verify-manual/ (durable across
# runtime restarts — /tmp is wiped). Usage: bash .verify-manual/run-mutation-chunks.sh
cd /home/hatch/workspace/secondboot
restart() {
  ./scripts/stop-secondboot.sh
  sleep 2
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
START_AT=0 END_AT=45 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r7.log 2>&1
echo "R7_EXIT=$?"
restart
START_AT=45 END_AT=75 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r8.log 2>&1
echo "R8_EXIT=$?"
restart
START_AT=75 END_AT=200 RESUME=1 node scripts/mutation-flows.mjs > .verify-manual/mutation-r9.log 2>&1
echo "R9_EXIT=$?"
for f in .verify-manual/mutation-r7.log .verify-manual/mutation-r8.log .verify-manual/mutation-r9.log; do
  echo "== $f =="; grep -c "^PASS" $f; grep "^FAIL" $f || echo "no FAIL lines"
done
