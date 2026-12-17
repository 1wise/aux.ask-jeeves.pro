#!/usr/bin/env bash
# ============================================================================
# AUX 8.1-beta.1 · INSTALADOR PRODUCCION EN EXCALIBUR (aux.ask-jeeves.pro)
# ============================================================================
# Timestamp        : 2026-12-17
# Version          : 8.1-beta.1
# Author & Credits : https://www.alawise.es/1-s
# License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
#
# Propósito:
#   Despliega y verifica `aux.ask-jeeves.pro` (A + AAAA en Excalibur) usando
#   la configuración documentada en `aux.config.json`.
# ============================================================================

set -euo pipefail

APP_DIR="${APP_DIR:-/opt/aux-ask-jeeves}"
SERVICE_NAME="aux-ask-jeeves.service"
PORT_NUM="${PORT:-3000}"

echo "[1/5] Checking workspace at ${APP_DIR}..."
cd "${APP_DIR}"

if [[ "${1:-}" == "--pull" || "${GIT_PULL:-0}" == "1" ]]; then
  echo "[1b/5] Pulling latest changes from Git..."
  git pull --ff-only
fi

echo "[2/5] Installing dependencies, running tests and TypeScript checks..."
npm ci
npm test
npm run lint

echo "[3/5] Building standalone production bundle for aux.ask-jeeves.pro..."
VITE_AUX_EDITION=standalone npm run build

echo "[4/5] Installing systemd unit (${SERVICE_NAME})..."
sudo install -m 0644 "${APP_DIR}/deploy/${SERVICE_NAME}" "/etc/systemd/system/${SERVICE_NAME}"
sudo systemctl daemon-reload
sudo systemctl enable --now "${SERVICE_NAME}"
sudo systemctl restart "${SERVICE_NAME}"

echo "[5/5] Verifying local health, config, and Ask-Jeeves model catalog..."
sleep 2
curl -fsS "http://127.0.0.1:${PORT_NUM}/api/health" && echo ""
curl -fsS "http://127.0.0.1:${PORT_NUM}/api/ai/models" | head -c 300 && echo ""
curl -fsS "http://127.0.0.1:${PORT_NUM}/api/crawler/manifest" | head -c 300 && echo ""

echo "Done! aux.ask-jeeves.pro backend is live on 127.0.0.1:${PORT_NUM}."
echo "Next: enable deploy/Caddyfile or deploy/nginx-aux.ask-jeeves.pro.conf for HTTPS (A + AAAA)."
