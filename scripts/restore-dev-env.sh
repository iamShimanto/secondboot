#!/usr/bin/env bash
# SecondBoot dev-env restore after a VM restart (apt packages do NOT survive
# restarts on this VM — PostgreSQL, Redis and pnpm are wiped; ~/workspace
# and ~/.cache survive). Re-run after any restart, then start the servers
# with SB_BACKEND_PORT=4001 ./scripts/start-secondboot.sh.
# Usage: bash scripts/restore-dev-env.sh 2>&1 | tee .restore.log
# (append, never truncate, so a killed run keeps its history)
set -euo pipefail

echo "== restore start: $(date -u +%FT%TZ) =="

if ! command -v psql >/dev/null 2>&1; then
  echo "-- apt update + install postgresql redis-server (long pole; watch /var/lib/apt/lists/partial/ for growth) --"
  apt-get -o Acquire::http::Proxy="$http_proxy" \
    -o Acquire::https::Proxy="$https_proxy" update -qq
  DEBIAN_FRONTEND=noninteractive apt-get \
    -o Acquire::http::Proxy="$http_proxy" \
    -o Acquire::https::Proxy="$https_proxy" \
    install -y -qq postgresql redis-server
else
  echo "-- postgresql already installed --"
fi

if ! pg_lsclusters 2>/dev/null | grep -q "16.*main.*online"; then
  pg_ctlcluster 16 main start || true
fi
for _ in $(seq 1 30); do
  pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1 && break
  sleep 1
done
pg_isready -h 127.0.0.1 -p 5432

redis-server --daemonize yes --port 6379 --save '' --appendonly no 2>/dev/null || true
redis-cli ping

su postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='secondboot'\"" | grep -q 1 || \
  su postgres -c "psql -c \"CREATE ROLE secondboot LOGIN PASSWORD 'secondboot_dev';\""
# The role password must match backend/.env's DATABASE_URL (created by an
# earlier setup with its own password — hardcoding secondboot_dev here broke
# migrate with P1000). Always (re)set it from .env.
SB_DB_PW=$(python3 -c "
import re
from urllib.parse import urlparse, unquote
env = open('$HOME/workspace/secondboot/backend/.env').read()
m = re.search(r'^DATABASE_URL=(.*)$', env, re.M)
print(unquote(urlparse(m.group(1).strip()).password or ''))")
su postgres -c "psql -c \"ALTER ROLE secondboot PASSWORD '$SB_DB_PW';\""
su postgres -c "psql -c \"ALTER ROLE secondboot CREATEDB;\""
for db in secondboot secondboot_test; do
  su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='$db'\"" | grep -q 1 || \
    su postgres -c "psql -c \"CREATE DATABASE $db OWNER secondboot;\""
done

if ! command -v pnpm >/dev/null 2>&1; then
  echo "-- installing pnpm 10 globally --"
  npm install -g pnpm@10.34.9
fi
pnpm --version

cd ~/workspace/secondboot/backend
echo "-- migrate deploy (dev DB) --"
pnpm db:migrate
echo "-- seed dev DB --"
pnpm db:seed
echo "-- build backend --"
pnpm build

echo "== restore done: $(date -u +%FT%TZ) =="
echo "RESTORE_EXIT=0"
