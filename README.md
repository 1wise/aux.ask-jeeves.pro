<!-- Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s -->

# Ask-Jeeves Crawler v2.0.0

**Proyecto 01 de Ask-Jeeves** · [aux.ask-jeeves.pro](https://aux.ask-jeeves.pro)

El crawler comprueba enlaces, descubre variantes y propone actualizaciones del catálogo de imágenes y herramientas de arranque.

| Versión | Rama | Estado |
| --- | --- | --- |
| 1 · Ei | [v1-ei](https://github.com/1wise/aux.ask-jeeves.pro/tree/v1-ei) | Copia íntegra del [último `main` de Ei](https://github.com/1wise/aux.ask-jeeves.pro/commit/4af7c53f819b760712244724761174fd8e87417d). Conserva el fallo conocido de Insert Coin. |
| 2.0.0 | [main](https://github.com/1wise/aux.ask-jeeves.pro/tree/main) | Versión activa del crawler para Excalibur. |

Los dominios `aux.ask-jeeves.es` y `aux.ask-jeeves.eu` quedan reservados para futuros rastreadores DNS. Esta aplicación solo configura `aux.ask-jeeves.pro`.

[AUX Assist Suite](https://github.com/1wise/aux.1-s.es) 8.1-beta.1 tiene repositorio y ciclo de versiones propios en [aux.1-s.es](https://aux.1-s.es). Allí se mantienen el despliegue asistido, el rescate y el arranque iPXE. El crawler puede intercambiar catálogos compatibles.

La versión 2 incorpora el barrido reanudable de todo el catálogo, selección por filtros, descubrimiento de variantes y una segunda pasada de comprobación antes del alta. La consola rápida en `/consola/` permite consultas puntuales, cURL y recetas iPXE. Ambas vistas parten del mismo catálogo con 1.002 recursos de 161 familias, incluidas 50 entradas i386. El catálogo de trabajo se puede exportar sin cambiar el fichero de producción.

**[Guía de lotes, actualización y reanudación](LOTES.md)**

En `/api/health` y `/api/crawler/manifest` `project_number` identifica el proyecto y los campos `version` y `crawler_version` identifican la aplicación. `catalog_version` identifica el catálogo cargado. En la exportación del catálogo y en `/api/crawler/catalog`, `version` sigue identificando los datos para conservar la compatibilidad. El manifiesto conserva el identificador de esquema original para los clientes existentes.

## Selección de Avatar del 18 de diciembre de 2026

Los dos rastreos declararon 1.818 comprobaciones. La [selección de Avatar](https://github.com/1wise/aux.ask-jeeves.pro/blob/b926af951ae5e45f4e8a0ce210850b14d5c42bf5/src/data/catalog.json) contiene 500 identificadores y 497 URL distintas. Al cruzarla con la [base de 685 recursos](https://github.com/1wise/aux.ask-jeeves.pro/blob/b0c35cd1b8108ed23e2682bb4e5485dfb323e5fa/src/data/catalog.json) se actualizaron 183 observaciones HTTP, se incorporaron 317 variantes y se conservaron intactos otros 502 recursos.

El catálogo resultante incluye 688 registros con evidencia HTTP positiva y 314 pendientes. Las cifras corresponden a observaciones importadas. Ni una respuesta HTTP ni una suma publicada acreditan que se haya verificado el contenido o probado el arranque. Se mantienen las políticas, identidades y recetas originales. La marca de IA queda en los metadatos, fuera de los 24 bits de PASCDE.

La pestaña **Avatar** permite previsualizar una selección antes de aplicarla y comprobar las etiquetas de un menú iPXE sin ejecutarlo. El menú recibido tiene 36 opciones de recurso sin destino y tres opciones de retorno sin etiqueta. Se mantiene fuera del arranque. El barrido filtrado permite seleccionar las 500 observaciones, las 317 variantes o los registros pendientes.

Para reproducir la integración desde un repositorio con el historial completo, usar una carpeta temporal y un nuevo archivo de salida.

```bash
dir=$(mktemp -d) &&
git show b0c35cd1b8108ed23e2682bb4e5485dfb323e5fa:src/data/catalog.json > "$dir/base.json" &&
git show b926af951ae5e45f4e8a0ce210850b14d5c42bf5:src/data/catalog.json > "$dir/avatar.json" &&
node --import tsx scripts/integrate.mjs "$dir/base.json" "$dir/avatar.json" "$dir/resultado.json" &&
cmp "$dir/resultado.json" src/data/catalog.json
```

## Inferencia en Excalibur

El panel principal y la consola rápida envían las consultas al servidor del crawler. La selección por nombre sustituye la antigua ruta de Jeeves. La [guía de conexión](EXCALIBUR.md) explica las credenciales, la prueba de cada motor y el diagnóstico de errores.

## 1. Configuración Maestra Documentada (`aux.config.json`)

Todos los parámetros operativos de servidor, rastreador, motores AI, seguridad, almacenamiento local y despliegue están centralizados y comentados en [`aux.config.json`](./aux.config.json) (sin secretos). También puede consultarse en vivo en modo solo lectura a través de `GET /api/config`.

| Bloque en `aux.config.json` | Parámetros principales |
| --- | --- |
| `edition` | `domain` (`aux.ask-jeeves.pro`), `public_origin`, `default_mode` (`standalone`), `crawler_rank` (`01`) y enlaces externos. |
| `server` | `default_port` (`3000`), `bind_host` (`0.0.0.0`), `trust_proxy_hops`, `json_body_limit`, `public_get_cache_seconds`, `public_get_cors_origin`. |
| `crawler` | `user_agent`, `request_timeout_ms`, `max_response_bytes` (16 MiB en Node), `max_redirect_hops`, `max_sources_per_batch`, `max_catalog_entries_per_chunk`, `catalog_concurrency`, `default_depth_level` (`C:0..C:3`), `discover_variants_by_default`, `api_catalog_default_limit`, `api_catalog_max_limit`. |
| `ai_engine` | `enabled`, `default_engine` (`crawler-url`), `engines` (`crawler-url`, `ipxe-cookmaster`, `recommend`), `model`, `thinking_level`, `store_interactions`, `max_query_chars`, `max_candidates`, `max_reference_ipxe_recipes`, `api_key_env_var` (`GEMINI_API_KEY`). |
| `model_catalog` | Catálogo oficial `ask-jeeves.pro` v0.1.7: 6 modelos embebidos `1wise · Excalibur` (`Gemma 3 12B IT`, `Qwen3 4B`, `DeepSeek R1 7B`, `Ministral 3 8B`, `GPT-OSS 20B`, `Llama 3.1 8B Instruct`) y 7 familias `Origin API · Insert Coin` (`GPT`, `Gemini`, `Grok`, `Claude`, `Mistral`, `DeepSeek`, `Qwen`). |
| `security` | `refuse_https_downgrade`, `block_private_and_loopback_ips`, `strict_source_allowlist`, `server_side_catalog_lookup_only`, `block_ipxe_shell_metacharacters`. |
| `storage_keys` | Claves `localStorage` del navegador para políticas PASCDE, prioridades, evidencias de arranque, recetas iPXE y descubrimientos. |
| `deploy` | `working_directory`, rutas TLS para Nginx, `proxy_read_timeout_seconds` y `systemd_restart_sec`. |

---

## 2. Variables de Entorno (`.env`)

Copia `.env.example` a `.env` (nunca subas `.env` a Git):

```bash
cp .env.example .env
```

Variables soportadas:

- `PORT`: puerto HTTP del servidor Express (por defecto toma `server.default_port` de `aux.config.json`, `3000`).
- `PUBLIC_CRAWLER_ORIGIN`: origen HTTPS público (por defecto `https://aux.ask-jeeves.pro`).
- Excalibur usa los puertos fijos 17001–17006 en `127.0.10.1`. El servidor valida el identificador anunciado en `/v1/models` del puerto elegido. Se ignoran los ajustes anteriores de puerto.
- `AUX_LLM_API_KEY` es opcional para los motores que exigen Bearer. La identificación de operadores usa Basic y queda separada de la clave del motor.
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
| `POST` | `/api/ai/validate-response` | Desenvuelve y valida la salida JSON cruda de un `curl` de cliente contra los recursos del catálogo activo. |
| `GET` | `/robots.txt` · `/sitemap.xml` | Indexación limpia para `aux.ask-jeeves.pro`. |

---

## 5. Actualización en Excalibur

El servidor requiere Node.js 24, npm, Git, curl y systemd. La unidad utiliza `/usr/bin/node` y lee el entorno existente en `/opt/aux-ask-jeeves/.env`. El instalador fija el servidor web en `127.0.0.1`. En Excalibur el puerto 3000 está ocupado. Se propone 17300 y se comprueba su disponibilidad antes de instalar. Los puertos de los modelos permanecen en 127.0.10.1.

Trabajar desde una copia nueva en la cuenta de despliegue. La prueba con Node 24 no necesita instalar dependencias. Se puede ejecutar aunque el directorio de servicio en /opt pertenezca a otra cuenta.

```bash
cd "$HOME" &&
dir=$(mktemp -d "$HOME/aux-ask-jeeves.XXXXXXXX") &&
git clone --depth 1 --branch main https://github.com/1wise/aux.ask-jeeves.pro.git "$dir" &&
cd "$dir" &&
npm run llm:check -- --test qwen3-4b
```

Tras obtener `AUX_OK`, desde esa misma terminal y dentro del clon, instalar con una cuenta con acceso a sudo.

```bash
bash deploy/install-excalibur.sh --port 17300
```

La opción `--check-port --port 17300` comprueba el puerto sin compilar. Si el puerto está ocupado, el instalador sale antes de modificar servicios. En actualizaciones sin `--port` se reutiliza el puerto de la unidad instalada. En una instalación nueva sin ese parámetro se mantiene el valor histórico 3000.

El parámetro `--check` compila en un directorio temporal, ejecuta pruebas y recorre el catálogo en C:0 sin activar el servicio. La instalación completa también crea una carpeta de versión en `/opt`, cambia solo la unidad `aux-ask-jeeves.service` y comprueba la API local. Si falla la comprobación, el instalador intenta restaurar la unidad anterior. Conserva el árbol Git, los datos de la suite y las instalaciones previas. El registro nuevo reside en `/var/lib/aux-ask-jeeves/data/`. Si hay un registro histórico, revisar su migración por separado.

Las plantillas de [Nginx](deploy/nginx-aux.ask-jeeves.pro.conf) y [Caddy](deploy/Caddyfile) se ofrecen para revisión. La instalación conserva el proxy y los certificados actuales. La carpeta `proxy/` de la versión instalada contiene copias adaptadas al puerto elegido. Tras la comprobación local, revisar solo el host de `aux.ask-jeeves.pro` según [la guía de Excalibur](EXCALIBUR.md). Comparar las respuestas interna y pública.

```bash
curl --noproxy 127.0.0.1 -fsS http://127.0.0.1:17300/api/health
curl -fsS https://aux.ask-jeeves.pro/api/health
```

El resultado esperado contiene `"project_number":"01"`, `"version":"2.0.0"` y, con la instantánea incluida, `"catalog_version":"2026-12-18-avatar"`. Esta comprobación no prueba la inferencia de los modelos, la disponibilidad de los editores ni el arranque de las imágenes.

[Author & Credits](https://www.alawise.es/1-s) · CC BY-NC-SA 4.0 / Apache-2.0
