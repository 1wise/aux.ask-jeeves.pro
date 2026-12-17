/**
 * ============================================================================
 * AUX 8.1-beta.1 · CONFIGURACIÓN DE EDICIÓN INDEPENDIENTE (aux.ask-jeeves.pro)
 * ============================================================================
 * Timestamp        : 2026-12-17
 * Version          : 8.1-beta.1
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Define los parámetros de publicación independiente del rastreador AUX como
 *   primer rastreador insignia de Ask-Jeeves (`aux.ask-jeeves.pro`), manteniendo
 *   compatibilidad total con la suite completa `aux.1-s.es`.
 *   Determina automáticamente el modo inicial según el dominio activo, parámetro
 *   de consulta (`?mode=standalone` / `?mode=suite`) o variable `VITE_AUX_EDITION`.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - editio         (lat. edición)        : modo de presentación (standalone vs suite)
 *   - hospes         (lat. anfitrión)      : dominio público de despliegue
 *   - pharos         (gr. φάρος, insignia) : metadatos de marca Ask-Jeeves #01
 * ============================================================================
 */

import auxConfigData from '../../aux.config.json' with { type: 'json' };

/** Configuración maestra documentada cargada desde `/aux.config.json`. */
export const AUX_CONFIG = auxConfigData;

/** Modos de presentación admitidos por la consola web. */
export type ModoEdicionAux = 'standalone' | 'suite';

const dominioPadreCalculado = AUX_CONFIG.edition.parent_portal
  .replace(/^https?:\/\//i, '')
  .replace(/\/.*$/, '');

const repositorioGitCalculado = (
  AUX_CONFIG._metadata?.Repository || 'https://github.com/1wise/aux.1-s.es'
).replace(/\/+$/, '');

/** Metadatos públicos del despliegue independiente en Ask-Jeeves (derivados de `aux.config.json`). */
export const PHAROS_ASK_JEEVES = {
  dominio: AUX_CONFIG.edition.domain,
  origen: AUX_CONFIG.edition.public_origin.replace(/\/$/, ''),
  dominioPadre: dominioPadreCalculado,
  origenPadre: AUX_CONFIG.edition.parent_portal,
  origenAuxOficial: AUX_CONFIG.edition.aux_portal,
  repositorioGit: repositorioGitCalculado,
  descargaZipUrl: `${repositorioGitCalculado}/archive/refs/heads/main.zip`,
  descargaTarGzUrl: `${repositorioGitCalculado}/archive/refs/heads/main.tar.gz`,
  releasesGitUrl: `${repositorioGitCalculado}/releases`,
  nombreProducto: AUX_CONFIG.edition.product_name,
  lemaProducto: AUX_CONFIG.edition.tagline,
  identificadorServicio: AUX_CONFIG.edition.service_id,
  rangoRastreador: AUX_CONFIG.edition.crawler_rank,
} as const;

/**
 * Determina el modo de presentación inicial (`standalone` para `aux.ask-jeeves.pro`
 * o `suite` para la consola completa `aux.1-s.es`).
 *
 * Reglas de prioridad:
 *   1. Parámetro explícito en URL (`?mode=suite` o `?mode=standalone`).
 *   2. Dominio oficial configurado en `aux.config.json` (`standalone_hosts_suffix`).
 *   3. Preferencia guardada del operador en `localStorage`.
 *   4. Dominio de suite configurado en `aux.config.json` (`suite_hosts_suffix`).
 *   5. Variable de compilación `VITE_AUX_EDITION` (`standalone` o `suite`).
 *   6. Por defecto: `AUX_CONFIG.edition.default_mode`.
 */
export function resolverModoEdicionInicial(
  hostname: string,
  search: string,
  envEdition?: string,
  preferenciaGuardada?: string | null,
): ModoEdicionAux {
  const hostLimpio = (hostname || '').trim().toLowerCase();
  const params = new URLSearchParams(search || '');
  const modoQuery = (params.get('mode') || params.get('edition') || '').trim().toLowerCase();

  if (modoQuery === 'suite' || modoQuery === 'full' || modoQuery === 'aux') {
    return 'suite';
  }
  if (modoQuery === 'standalone' || modoQuery === 'ask-jeeves' || modoQuery === 'crawler') {
    return 'standalone';
  }

  // En el dominio oficial de Ask-Jeeves se prioriza siempre el modo independiente
  const sufijoStandalone = AUX_CONFIG.edition.standalone_hosts_suffix.toLowerCase();
  if (hostLimpio === PHAROS_ASK_JEEVES.dominio || hostLimpio.endsWith(sufijoStandalone)) {
    return 'standalone';
  }

  if (preferenciaGuardada === 'suite' || preferenciaGuardada === 'standalone') {
    return preferenciaGuardada;
  }

  // En el dominio completo aux.1-s.es se muestra la suite completa por defecto
  const sufijoSuite = AUX_CONFIG.edition.suite_hosts_suffix.toLowerCase();
  const dominioSuite = AUX_CONFIG.edition.aux_portal
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  if (hostLimpio === dominioSuite || hostLimpio.endsWith(sufijoSuite)) {
    return 'suite';
  }

  const envLimpio = (envEdition || '').trim().toLowerCase();
  if (envLimpio === 'suite' || envLimpio === 'aux') {
    return 'suite';
  }
  if (envLimpio === 'standalone' || envLimpio === 'ask-jeeves') {
    return 'standalone';
  }

  return AUX_CONFIG.edition.default_mode === 'suite' ? 'suite' : 'standalone';
}

/**
 * Genera plantillas listas para producción (Caddy, Nginx, systemd, CLI y copia
 * de `aux.config.json`) a partir de los parámetros documentados en `/aux.config.json`.
 */
export function construirPlantillasDespliegue(
  versionCatalogo: string,
  puerto = AUX_CONFIG.server.default_port,
) {
  const dominio = PHAROS_ASK_JEEVES.dominio;
  const origen = PHAROS_ASK_JEEVES.origen;
  const deploy = AUX_CONFIG.deploy;

  const caddyfile = `${dominio} {
  encode zstd gzip
  reverse_proxy 127.0.0.1:${puerto} {
    header_up Host {host}
    header_up X-Real-IP {remote_host}
    header_up X-Forwarded-Proto {scheme}
  }
}`;

  const nginx = `server {
  listen 80;
  listen [::]:80;
  server_name ${dominio};
  return 301 https://$host$request_uri;
}

server {
  listen 443 ssl http2;
  listen [::]:443 ssl http2;
  server_name ${dominio};

  ssl_certificate     ${deploy.nginx_ssl_cert_path};
  ssl_certificate_key ${deploy.nginx_ssl_key_path};

  location / {
    proxy_pass http://127.0.0.1:${puerto};
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout ${deploy.proxy_read_timeout_seconds}s;
  }
}`;

  const systemd = `[Unit]
Description=Ask-Jeeves Crawler #${PHAROS_ASK_JEEVES.rangoRastreador} (AUX ${versionCatalogo}) on ${dominio}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${deploy.working_directory}
EnvironmentFile=-${deploy.working_directory}/.env
Environment=NODE_ENV=production
Environment=PORT=${puerto}
Environment=VITE_AUX_EDITION=standalone
Environment=PUBLIC_CRAWLER_ORIGIN=${origen}
ExecStart=${deploy.working_directory}/node_modules/.bin/tsx server.ts
Restart=on-failure
RestartSec=${deploy.systemd_restart_sec}
NoNewPrivileges=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target`;

  const comandosActualizacion = `# 1. Update Excalibur from GitHub (${PHAROS_ASK_JEEVES.repositorioGit})
cd ${deploy.working_directory}
git pull --ff-only origin main

# 2. Reinstall deps, test, build & restart systemd service
npm ci
npm test && npm run lint
VITE_AUX_EDITION=standalone npm run build
sudo systemctl restart aux-ask-jeeves.service

# 3. Verify live production endpoints & 1wise owl favicon
curl -fsS http://127.0.0.1:${puerto}/api/health && echo ""
curl -fsS http://127.0.0.1:${puerto}/api/registry?limit=5 && echo ""
curl -fsSI http://127.0.0.1:${puerto}/favicon.ico | head -n 5

# Or run the all-in-one helper script:
# bash deploy/install-excalibur.sh --pull`;

  const comandosBuild = `# First-time install on Excalibur (${dominio} · A + AAAA ready)
git clone ${PHAROS_ASK_JEEVES.repositorioGit}.git ${deploy.working_directory}
cd ${deploy.working_directory}
npm ci
npm test && npm run lint
VITE_AUX_EDITION=standalone npm run build
NODE_ENV=production PORT=${puerto} PUBLIC_CRAWLER_ORIGIN=${origen} npm start`;

  const scriptExcalibur = `#!/usr/bin/env bash
set -euo pipefail
APP_DIR="\${APP_DIR:-${deploy.working_directory}}"
cd "\${APP_DIR}"
if [[ "\${1:-}" == "--pull" || "\${GIT_PULL:-0}" == "1" ]]; then
  git pull --ff-only
fi
npm ci
npm test
npm run lint
VITE_AUX_EDITION=standalone npm run build
sudo install -m 0644 "\${APP_DIR}/deploy/aux-ask-jeeves.service" /etc/systemd/system/aux-ask-jeeves.service
sudo systemctl daemon-reload
sudo systemctl enable --now aux-ask-jeeves.service
sudo systemctl restart aux-ask-jeeves.service
sleep 2
curl -fsS "http://127.0.0.1:\${PORT:-${puerto}}/api/health" && echo ""
`;

  const auxConfigJson = JSON.stringify(AUX_CONFIG, null, 2);

  return {
    caddyfile,
    nginx,
    systemd,
    comandosActualizacion,
    comandosBuild,
    scriptExcalibur,
    auxConfigJson,
  };
}
