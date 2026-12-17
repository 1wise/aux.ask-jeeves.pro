<!--
  ============================================================================
  AUX 8.1-beta.1 · ASK-JEEVES CRAWLER #01 (`aux.ask-jeeves.pro`)
  ============================================================================
  Timestamp        : 2026-12-17
  Version          : 8.1-beta.1
  Author & Credits : https://www.alawise.es/1-s
  License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
  Repository       : https://github.com/1wise/aux.1-s.es
  ============================================================================
-->

# AUX 8.1-beta.1 · Ask-Jeeves Crawler #01 (`aux.ask-jeeves.pro`)

Primer rastreador insignia de **Ask-Jeeves** (`aux.ask-jeeves.pro`) totalmente compatible con la suite completa **AUX** (`aux.1-s.es`). Audita en vivo **685 recursos verificados** en **161 familias** (Linux, rescate, menús iPXE/netboot, servidores/routers, BSD, Windows y macOS), descubre variantes hermanas (`SHA256SUMS`, nuevas versiones, arquitecturas y ediciones) sin descargar ISOs completas, e integra los motores **Crawler URL AI** e **iPXE Cookmaster AI** anclados estrictamente al catálogo real.

---

## 1. Configuración Maestra Documentada (`aux.config.json`)

Todos los parámetros operativos de servidor, rastreador, motores AI, seguridad, almacenamiento local y despliegue están centralizados y comentados en [`aux.config.json`](./aux.config.json) (sin secretos). También puede consultarse en vivo en modo solo lectura a través de `GET /api/config`.

| Bloque en `aux.config.json` | Parámetros principales |
| --- | --- |
| `edition` | `domain` (`aux.ask-jeeves.pro`), `public_origin`, `default_mode` (`standalone` / `suite`), `standalone_hosts_suffix`, `suite_hosts_suffix`, `crawler_rank`, portales `ask-jeeves.pro` / `aux.1-s.es` / `pxe.1-s.es` / `tec.1-s.es`. |
| `server` | `default_port` (`3000`), `bind_host` (`0.0.0.0`), `trust_proxy_hops`, `json_body_limit`, `public_get_cache_seconds`, `public_get_cors_origin`. |
| `crawler` | `user_agent`, `request_timeout_ms`, `max_response_bytes` (4 MiB), `max_redirect_hops`, `max_sources_per_batch`, `max_catalog_entries_per_chunk`, `catalog_concurrency`, `default_depth_level` (`C:0..C:3`), `discover_variants_by_default`, `api_catalog_default_limit`, `api_catalog_max_limit`. |
| `ai_engine` | `enabled`, `default_engine` (`crawler-url`), `engines` (`crawler-url`, `ipxe-cookmaster`, `recommend`), `model`, `thinking_level`, `store_interactions`, `max_query_chars`, `max_candidates`, `max_reference_ipxe_recipes`, `api_key_env_var` (`GEMINI_API_KEY`). |
| `model_catalog` | Catálogo oficial `ask-jeeves.pro` v0.1.7: 6 modelos embebidos `1wise · Excalibur` (`Gemma 3 12B IT`, `Qwen3 4B`, `DeepSeek R1 7B`, `Ministral 3 8B`, `GPT-OSS 20B`, `Llama 3.1 8B Instruct`) y 7 familias `Origin API · Insert Coin` (`GPT`, `Gemini`, `Grok`, `Claude`, `Mistral`, `DeepSeek`, `Qwen`). |
| `security` | `refuse_https_downgrade`, `block_private_and_loopback_ips`, `strict_source_allowlist`, `server_side_catalog_lookup_only`, `block_ipxe_shell_metacharacters`. |
| `storage_keys` | Claves `localStorage` del navegador para edición, políticas PASCDE, prioridades, evidencias de arranque, recetas iPXE y descubrimientos. |
| `deploy` | `working_directory`, rutas TLS para Nginx, `proxy_read_timeout_seconds` y `systemd_restart_sec`. |

---

## 2. Variables de Entorno (`.env`)

Copia `.env.example` a `.env` (nunca subas `.env` a Git):

```bash
cp .env.example .env
```

Variables soportadas:

- `PORT`: puerto HTTP del servidor Express (por defecto toma `server.default_port` de `aux.config.json`, `3000`).
- `VITE_AUX_EDITION`: `standalone` (publicación `aux.ask-jeeves.pro`) o `suite` (consola completa `aux.1-s.es`).
- `PUBLIC_CRAWLER_ORIGIN`: origen HTTPS público (por defecto `https://aux.ask-jeeves.pro`).
- `ASK_JEEVES_GATEWAY_URL` / `ASK_JEEVES_GATEWAY_TOKEN`: pasarela `1wise · Excalibur` para los 6 modelos embebidos.
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `DEEPSEEK_API_KEY`, `DASHSCOPE_API_KEY`: claves de servidor (perfil **Origin API / Insert Coin**); nunca se exponen en el navegador.

---

## 3. Desarrollo, Pruebas y Compilación

```bash
npm install
npm test        # Batería unitaria determinista (PASCDE, SSRF, 12 adaptadores, propuestas, AI, aux.config.json)
npm run lint    # Comprobación estricta TypeScript (tsc --noEmit)
npm run build   # Compilación de producción en dist/
npm run dev     # Servidor Express + Vite en http://localhost:3000
```

---

## 4. API REST Pública (`aux.ask-jeeves.pro`)

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/api/health` | Estado del servicio y contadores del catálogo. |
| `GET` | `/api/config` | Configuración maestra documentada (`aux.config.json`, solo lectura, sin secretos). |
| `GET` | `/api/ai/models` | Catálogo `ask-jeeves.pro` v0.1.7 (6 modelos `1wise · Excalibur` + 7 familias `Origin API` con disponibilidad en servidor). |
| `GET` | `/api/crawler/manifest` | Manifiesto Ask-Jeeves Crawler #01, cobertura por categoría y contrato de seguridad. |
| `GET` | `/api/crawler/catalog` | Feed JSON paginado y filtrable (`?category=&family=&q=&limit=&offset=`). |
| `GET` | `/api/crawler/sources` | 46 fuentes oficiales declaradas y 71 ranuras regex. |
| `POST` | `/api/crawler/catalog-sweep` | Barrido acotado por `entryIds` (`C:0..C:3`) y descubrimiento de variantes hermanas. |
| `POST` | `/api/crawler/run` | Ejecución por adaptadores oficiales (`html-walk`, `alpine-releases`, `fedora-artifacts`, `github-assets`, etc.). |
| `POST` | `/api/crawler/probe-candidate` | Verificación `HEAD`/Range y emparejamiento de URLs candidatas (`catalog_repair`). |
| `POST` | `/api/ai/ask` | Motores **Crawler URL AI**, **iPXE Cookmaster AI** y **Catalog Advisor** (por defecto solo modelos `1wise · Excalibur`; Origin API exige opt-in explícito). |
| `POST` | `/api/ai/client-request` | Genera el comando `curl` anclado al catálogo para ejecutarlo desde el terminal del cliente con `$API_KEY` local (sin claves en servidor ni navegador). |
| `POST` | `/api/ai/validate-response` | Desenvuelve y valida la salida JSON cruda de un `curl` de cliente contra los 685 recursos reales de AUX. |
| `GET` | `/robots.txt` · `/sitemap.xml` | Indexación limpia para `aux.ask-jeeves.pro`. |

---

## 5. Despliegue en Producción en Excalibur (`aux.ask-jeeves.pro` · A + AAAA)

DNS verificado para `aux.ask-jeeves.pro` (IPv4 `A` + IPv6 `AAAA` hacia Excalibur). El repositorio incluye todos los ficheros listos en [`deploy/`](./deploy/):

- [`deploy/aux-ask-jeeves.service`](./deploy/aux-ask-jeeves.service) — Unidad `systemd` (`NODE_ENV=production`, `VITE_AUX_EDITION=standalone`, `PUBLIC_CRAWLER_ORIGIN=https://aux.ask-jeeves.pro`).
- [`deploy/Caddyfile`](./deploy/Caddyfile) — Proxy inverso dual-stack con TLS automático.
- [`deploy/nginx-aux.ask-jeeves.pro.conf`](./deploy/nginx-aux.ask-jeeves.pro.conf) — Proxy inverso Nginx IPv4 + IPv6 (`listen 443 ssl http2;` + `listen [::]:443 ssl http2;`).
- [`deploy/install-excalibur.sh`](./deploy/install-excalibur.sh) — Despliegue y verificación automática en un solo paso.

```bash
git clone https://github.com/1wise/aux.1-s.es.git /opt/aux-ask-jeeves
bash /opt/aux-ask-jeeves/deploy/install-excalibur.sh
```

Las mismas plantillas y `aux.config.json` también están disponibles para copiar o descargar en la pestaña **Publish & API** de la interfaz.

---

## 6. Publicación en Git

El repositorio incluye `.gitignore` limpio (excluyendo `node_modules/`, `dist/`, `.env*` y archivos temporales):

```bash
git init -b main
git add .
git commit -m "feat(aux): publish Ask-Jeeves Crawler #01 on aux.ask-jeeves.pro with documented aux.config.json and client curl AI"
git remote add origin https://github.com/1wise/aux.1-s.es.git
git push -u origin main
```

---

**Author & Credits:** [https://www.alawise.es/1-s](https://www.alawise.es/1-s) · **License:** CC BY-NC-SA 4.0 / Apache-2.0
