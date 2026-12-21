#!/usr/bin/env bash
set -euo pipefail

echo "=== Status Backend REST API ==="
for item in \
  "SIAKAD|http://localhost:4001/api/v1/health" \
  "HRIS|http://localhost:4002/api/v1/health" \
  "Keuangan|http://localhost:4003/api/v1/health" \
  "PMB|http://localhost:4004/api/v1/health"; do
  name="${item%%|*}"
  url="${item##*|}"
  if resp=$(curl -sf "$url" 2>/dev/null); then
    echo "  [OK] $name ($url) -> $resp"
  else
    echo "  [MATI] $name ($url)"
  fi
done

echo "=== Status Portal Web Frontend ==="
for item in \
  "Portal SIAKAD|http://localhost:3100" \
  "Portal Pegawai|http://localhost:3101" \
  "Portal Keuangan|http://localhost:3102" \
  "Portal PMB|http://localhost:3103" \
  "Keycloak SSO (realm kampus)|http://localhost:8081/realms/kampus/.well-known/openid-configuration"; do
  name="${item%%|*}"
  url="${item##*|}"
  if curl -sf "$url" >/dev/null 2>&1; then
    echo "  [OK] $name ($url)"
  else
    echo "  [MATI] $name ($url)"
  fi
done
