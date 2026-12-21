#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_DIR="$ROOT/.run"
LOG_DIR="$RUN_DIR/logs"
mkdir -p "$LOG_DIR"

echo "==> Memastikan infrastruktur Docker (PostgreSQL, Redis, MinIO, Keycloak) aktif..."
docker compose -f "$ROOT/docker-compose.yml" up -d

start_service() {
  local name=$1
  local dir=$2
  local cmd=$3
  local pidfile="$RUN_DIR/$name.pid"
  local logfile="$LOG_DIR/$name.log"

  if [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "    $name sudah berjalan (PID $(cat "$pidfile"))"
    return
  fi

  (
    cd "$ROOT/$dir"
    setsid nohup bash -c "$cmd" > "$logfile" 2>&1 < /dev/null &
    echo $! > "$pidfile"
  )
  echo "    Menyalakan $name (PID $(cat "$pidfile"))"
}

for app in manajemen-pegawai keuangan pmb siakad; do
  if [ ! -f "$ROOT/$app/backend/dist/main.js" ] || [ ! -d "$ROOT/$app/frontend/.next" ]; then
    echo "==> Membangun $app (backend + frontend)..."
    (cd "$ROOT/$app" && npm run build)
  fi
done

echo "==> Menyalakan 4 backend REST API (4001-4004)..."
start_service "siakad-backend" "siakad" "node backend/dist/main.js"
start_service "hris-backend" "manajemen-pegawai" "node backend/dist/main.js"
start_service "keuangan-backend" "keuangan" "node backend/dist/main.js"
start_service "pmb-backend" "pmb" "node backend/dist/main.js"

echo "==> Menyalakan 4 portal web Next.js (3100-3103)..."
start_service "siakad-frontend" "siakad" "npm run start --workspace=frontend"
start_service "hris-frontend" "manajemen-pegawai" "npm run start --workspace=frontend"
start_service "keuangan-frontend" "keuangan" "npm run start --workspace=frontend"
start_service "pmb-frontend" "pmb" "npm run start --workspace=frontend"

echo "==> Menunggu seluruh layanan siap..."
for url in \
  "http://localhost:4001/api/v1/health" \
  "http://localhost:4002/api/v1/health" \
  "http://localhost:4003/api/v1/health" \
  "http://localhost:4004/api/v1/health" \
  "http://localhost:3100" \
  "http://localhost:3101" \
  "http://localhost:3102" \
  "http://localhost:3103" \
  "http://localhost:8081/realms/kampus/.well-known/openid-configuration"; do
  for _ in $(seq 1 40); do
    if curl -sf "$url" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
done

"$ROOT/scripts/health-all.sh"
