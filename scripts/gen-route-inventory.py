#!/usr/bin/env python3
"""Regenerate the API_CONTRACTS.md endpoint inventory from the routers.

Reads backend/src/modules/*/routes.ts, extracts every
router.<method>("<path>" ...) registration (path may be on the next line),
applies the mount prefix (auth -> /api/v1/auth, files -> /api/v1/files,
everything else carries its full /api/v1 path), and prints a Markdown table
sorted by path, then method (GET, POST, PUT, PATCH, DELETE), plus a count.
Usage: python3 scripts/gen-route-inventory.py
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
METHOD_ORDER = {"GET": 0, "POST": 1, "PUT": 2, "PATCH": 3, "DELETE": 4}
PREFIX = {"auth": "/api/v1/auth", "files": "/api/v1/files"}

CALL_RE = re.compile(
    r"\.(get|post|put|patch|delete)\(\s*[\"']([^\"']+)[\"']", re.IGNORECASE | re.DOTALL
)

rows = []
for path in sorted((ROOT / "backend" / "src" / "modules").glob("*/routes.ts")):
    module = path.parent.name
    text = path.read_text()
    for m in CALL_RE.finditer(text):
        method = m.group(1).upper()
        route = m.group(2)
        full = PREFIX.get(module, "/api/v1") + route
        rows.append((method, full, module))

rows.sort(key=lambda r: (r[1], METHOD_ORDER[r[0]]))
print(f"count: {len(rows)} (+2 health = {len(rows) + 2})")
print()
print("| Method | Path | Module |")
print("|---|---|---|")
for method, full, module in rows:
    print(f"| `{method}` | `{full}` | {module} |")
