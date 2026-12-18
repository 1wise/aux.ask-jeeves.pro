<!-- Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s -->

# Ask-Jeeves Crawler v2.0.0

[aux.ask-jeeves.pro](https://aux.ask-jeeves.pro) mantiene su propia numeración. El rastreador consulta el catálogo de [AUX Assist Suite](https://aux.1-s.es), que conserva su versión independiente.

| Componente | Versión |
| --- | --- |
| Ask-Jeeves Crawler | 2.0.0 |
| Catálogo inicial de AUX Assist Suite | 8.1-beta.1 |

La versión 2 incorpora el barrido reanudable de todo el catálogo, selección por filtros, descubrimiento de variantes y una segunda pasada de comprobación antes del alta. La consola rápida en `/consola/` permite consultas puntuales, cURL y recetas iPXE. Ambas vistas parten del mismo catálogo con 685 recursos de 161 familias, incluidas 19 entradas i386. El catálogo de trabajo se puede exportar sin cambiar el fichero de producción.

**[Guía de lotes, actualización y reanudación](LOTES.md)**

En `/api/health` y `/api/crawler/manifest` los campos `version` y `crawler_version` identifican la aplicación. `catalog_version` identifica el catálogo cargado. En la exportación del catálogo y en `/api/crawler/catalog`, `version` sigue identificando los datos para conservar la compatibilidad. El número de orden del rastreador en el registro de Ask-Jeeves permanece en `01`.

## 1. Configuración Maestra Documentada (`aux.config.json`)

Todos los parámetros operativos de servidor, rastreador, motores AI, seguridad, almacenamiento local y despliegue están centralizados y comentados en [`aux.config.json`](./aux.config.json) (sin secretos). También puede consultarse en vivo en modo solo lectura a través de `GET /api/config`.

| Bloque en `aux.config.json` | Parámetros principales |
| --- | --- |
| `edition` | `domain` (`aux.ask-jeeves.pro`), `public_origin`, `default_mode` (`standalone` / `suite`), `standalone_hosts_suffix`, `suite_hosts_suffix`, `crawler_rank`, portales `ask-jeeves.pro` / `aux.1-s.es` / `pxe.1-s.es` / `tec.1-s.es`. |
| `server` | `default_port` (`3000`), `bind_host` (`0.0.0.0`), `trust_proxy_hops`, `json_body_limit`, `public_get_cache_seconds`, `public_get_cors_origin`. |
| `crawler` | `user_agent`, `request_timeout_ms`, `max_response_bytes` (16 MiB en Node), `max_redirect_hops`, `max_sources_per_batch`, `max_catalog_entries_per_chunk`, `catalog_concurrency`, `default_depth_level` (`C:0..C:3`), `discover_variants_by_default`, `api_catalog_default_limit`, `api_catalog_max_limit`. |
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
- `ASK_JEEVES_GATEWAY_URL` admite únicamente la ruta HTTPS de Jeeves. El acceso local usa Basic por petición mediante Nginx. El token Bearer anterior queda sin uso.
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY`, `ANTHROPIC_API_KEY`, `MISTRAL_API_KEY`, `DEEPSEEK_API_KEY`, `DASHSCOPE_API_KEY`: claves de servidor (perfil **Origin API / Insert Coin**); nunca se exponen en el navegador.

---

## 3. Desarrollo, Pruebas y Compilación

```bash
npm ci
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
| `GET` | `/api/crawler/manifest` | Manifiesto Ask-Jeeves Crawler v2.0.0, cobertura por categoría y contrato de seguridad. |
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

## 5. Actualización en Excalibur

El servidor requiere Node.js 24, npm, Git, curl y systemd. La unidad utiliza `/usr/bin/node` y lee el entorno existente en `/opt/aux-ask-jeeves/.env`. El servidor escucha en `127.0.0.1:3000`. Comprobar que el puerto corresponde a este servicio. Revisar los ajustes de puerto y cualquier personalización de la unidad antes de actualizar.

Para una copia Git existente en la ruta estándar, usar una cuenta de despliegue con acceso a sudo.

```bash
cd /opt/aux-ask-jeeves &&
git pull --ff-only origin main &&
bash deploy/install-excalibur.sh
```

Para una primera instalación, clonar el repositorio en un directorio vacío y con permisos de escritura para la cuenta de despliegue.

```bash
git clone https://github.com/1wise/aux.ask-jeeves.pro.git /opt/aux-ask-jeeves &&
cd /opt/aux-ask-jeeves &&
bash deploy/install-excalibur.sh
```

El parámetro `--check` compila en un directorio temporal, ejecuta pruebas y recorre el catálogo en C:0 sin activar el servicio. La instalación completa también crea una carpeta de versión en `/opt`, cambia solo la unidad `aux-ask-jeeves.service` y comprueba la API local. Si falla la comprobación, el instalador intenta restaurar la unidad anterior. Conserva el árbol Git, los datos de la suite y las instalaciones previas. El registro nuevo reside en `/var/lib/aux-ask-jeeves/data/`. Si hay un registro histórico, revisar su migración por separado.

Las plantillas de [Nginx](deploy/nginx-aux.ask-jeeves.pro.conf) y [Caddy](deploy/Caddyfile) se ofrecen para revisión. La instalación conserva el proxy y los certificados actuales. Tras la activación, comparar las respuestas interna y pública.

```bash
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS https://aux.ask-jeeves.pro/api/health
```

El resultado esperado contiene `"version":"2.0.0"` y, con la instantánea incluida, `"catalog_version":"8.1-beta.1"`. Esta comprobación no prueba la inferencia de los modelos, la disponibilidad de los editores ni el arranque de las imágenes.

[Author & Credits](https://www.alawise.es/1-s) · CC BY-NC-SA 4.0 / Apache-2.0
