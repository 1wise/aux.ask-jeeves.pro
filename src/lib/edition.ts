// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// The project number and software version remain stable when the catalog changes.
import auxConfigData from '../../aux.config.json' with { type: 'json' };

/** Configuración maestra documentada cargada desde `/aux.config.json`. */
export const AUX_CONFIG = auxConfigData;

const dominioPadreCalculado = AUX_CONFIG.edition.parent_portal
  .replace(/^https?:\/\//i, '')
  .replace(/\/.*$/, '');

const repositorioGitCalculado = (
  AUX_CONFIG._metadata?.Repository || 'https://github.com/1wise/aux.ask-jeeves.pro'
).replace(/\/+$/, '');

/** Metadatos públicos del despliegue independiente en Ask-Jeeves (derivados de `aux.config.json`). */
export const PHAROS_ASK_JEEVES = {
  // Application releases are independent of catalog snapshots and crawler rank.
  version: AUX_CONFIG._metadata.Version,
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
 * Genera plantillas listas para producción (Caddy, Nginx, systemd, CLI y copia
 * de `aux.config.json`) a partir de los parámetros documentados en `/aux.config.json`.
 */
export function construirPlantillasDespliegue(
  versionCatalogo: string,
  puerto = AUX_CONFIG.server.default_port,
) {
  // Only embed an unprivileged TCP port in CLI and proxy templates.
  if (!Number.isInteger(puerto) || puerto < 1024 || puerto > 65535) {
    throw new RangeError('Puerto web fuera de rango');
  }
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

  # Protect the web form on this host. The crawler also authenticates the request before contacting a model.
  location ~ ^/api/(quick/)?ai/ask$ {
    auth_basic "Ask Jeeves PRO";
    auth_basic_user_file /etc/nginx/jeeves.htpasswd;
    client_max_body_size 32k;
    proxy_set_header Host $host;
    proxy_set_header Authorization $http_authorization;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_next_upstream off;
    proxy_read_timeout 740s;
    proxy_cache off;
    proxy_pass http://127.0.0.1:${puerto};
  }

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
Description=Ask-Jeeves Crawler v${PHAROS_ASK_JEEVES.version} on ${dominio}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${deploy.working_directory}
EnvironmentFile=-${deploy.working_directory}/.env
Environment=NODE_ENV=production
Environment=PUBLIC_CRAWLER_ORIGIN=${origen}
DynamicUser=yes
LoadCredential=jeeves.htpasswd:/etc/nginx/jeeves.htpasswd
StateDirectory=aux-ask-jeeves
Environment=AUX_STATE_DIR=/var/lib/aux-ask-jeeves
ExecStart=/usr/bin/env PORT=${puerto} AUX_BIND_HOST=127.0.0.1 /usr/bin/node --import tsx server.ts
Restart=on-failure
RestartSec=${deploy.systemd_restart_sec}
NoNewPrivileges=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target`;

  // Build as the operator, keeping deployment directories owned by the service.
  // A new checkout never depends on the ownership of a previous installation.
  const comandosBuild = `dir=$(mktemp -d "$HOME/aux-ask-jeeves.XXXXXXXX") &&
git clone --depth 1 --branch main ${PHAROS_ASK_JEEVES.repositorioGit}.git "$dir" &&
cd "$dir" &&
npm run llm:check -- --test qwen3-4b &&
bash deploy/install-excalibur.sh --port ${puerto}`;
  const comandosActualizacion = comandosBuild;
  const scriptExcalibur = `#!/usr/bin/env bash
# Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
set -euo pipefail
${comandosBuild}
`;

  const auxConfigJson = JSON.stringify({
    ...AUX_CONFIG,
    server: { ...AUX_CONFIG.server, default_port: puerto, bind_host: '127.0.0.1' },
  }, null, 2);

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
