#!/bin/bash
# Full Bug H fix-pass re-crawl: all 356 desktop routes + 28 mobile rich pages
# + key flows. Appends to .verify-manual/results.jsonl (the original run's
# evidence is preserved above the new lines) and splits the new run into
# .verify-manual/results-2026-11-28-fixpass.jsonl + run summary JSON.
# Usage: SB_BACKEND_PORT=4001 ./scripts/run-full-recrawl.sh
set -u
cd ~/workspace/secondboot
export SB_BACKEND_PORT="${SB_BACKEND_PORT:-4001}"
OUT=.verify-manual
BEFORE=$(wc -l < "$OUT/results.jsonl")
echo "results.jsonl lines before: $BEFORE"
for RANGE in "0 59" "60 119" "120 179" "180 239" "240 299" "300 355"; do
  set -- $RANGE
  echo "=== desktop batch $1-$2 $(date -u +%FT%TZ) ==="
  SB_BACKEND_PORT="$SB_BACKEND_PORT" ./scripts/run-crawl-batch.sh "$1" "$2" || echo "batch $1-$2 exited $?"
done
echo "=== mobile 28 rich pages $(date -u +%FT%TZ) ==="
SB_NO_RESTART=1 SB_BACKEND_PORT="$SB_BACKEND_PORT" ./scripts/run-crawl-batch.sh 0 0 --mobile --indices 0,1,3,8,9,30,302,305,306,309,310,311,312,313,315,317,320,321,324,327,328,334,337,343,344,346,349,352 || echo "mobile batch exited $?"
echo "=== key flows $(date -u +%FT%TZ) ==="
SB_BASE=http://localhost:3210 SB_API="http://localhost:$SB_BACKEND_PORT/api/v1" node scripts/manual-flows.mjs > "$OUT/flows-fixpass.log" 2>&1 || echo "flows exited $?"
AFTER=$(wc -l < "$OUT/results.jsonl")
echo "results.jsonl lines after: $AFTER"
tail -n +"$((BEFORE + 1))" "$OUT/results.jsonl" > "$OUT/results-2026-11-28-fixpass.jsonl"
python3 - "$BEFORE" "$AFTER" <<'PYEOF'
import json, sys, collections
before, after = int(sys.argv[1]), int(sys.argv[2])
path = ".verify-manual/results-2026-11-28-fixpass.jsonl"
recs = [json.loads(l) for l in open(path) if l.strip()]
c = collections.Counter((r.get("viewport"), r.get("verdict")) for r in recs)
summary = {
    "run": "2026-11-28-fixpass",
    "date": "2026-11-28",
    "lines_before": before,
    "lines_after": after,
    "records": len(recs),
    "counts": {f"{v}:{ver}": n for (v, ver), n in sorted(c.items())},
    "fails": [{"index": r.get("index"), "route": r.get("route"), "viewport": r.get("viewport"),
               "failedRequests": r.get("failedRequests"), "notes": r.get("notes")} for r in recs if r.get("verdict") == "fail"],
    "unresolvable": [{"index": r.get("index"), "route": r.get("route"), "viewport": r.get("viewport")} for r in recs if r.get("verdict") == "unresolvable-id"],
}
json.dump(summary, open(".verify-manual/run-2026-11-28-fixpass.json", "w"), indent=2)
print(json.dumps(summary["counts"], indent=2))
print("FAILS:", len(summary["fails"]))
for f in summary["fails"]:
    print("FAIL", f["viewport"], f["route"], f["failedRequests"], f["notes"])
print("UNRESOLVABLE:", len(summary["unresolvable"]))
PYEOF
echo "done"
