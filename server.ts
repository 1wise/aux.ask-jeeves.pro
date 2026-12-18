/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Servidor Express y Pasarela Segura del Rastreador
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Sirve la SPA React (vía `vite.middlewares` en desarrollo y `dist/` en
 *   producción) junto a la API REST del rastreador Ask-Jeeves Crawler 2.0.0:
 *     - `GET  /api/crawler/sources`: catálogo de 46 fuentes y 71 ranuras.
 *     - `POST /api/crawler/run`: ejecución en vivo (lotes 1..6) niveles C:0–C:3.
 *     - `POST /api/crawler/probe-candidate`: verificador `catalog_repair`.
 *
 * Invariantes de seguridad (Custos):
 *   1. Validación DNS previa a cada salto HTTP: bloquea cualquier IP privada,
 *      de bucle local, enlace local, CGNAT o reservada.
 *   2. Seguimiento manual de redirecciones (máx. 5 saltos) con rechazo
 *      automático de degradaciones HTTPS -> HTTP.
 *   3. Aplicación estricta de `allowed_hosts` + `mirror_redirect_origins`.
 *   4. Tope estricto de 4 MiB en respuestas de metadatos (comprobado tanto en
 *      cabecera `Content-Length` como durante el flujo) y tiempo límite de 10 s.
 *   5. Sonda `HEAD` con respaldo acotado `Range: bytes=0-511` solo en 405/501.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - custos (latín): verificación DNS pública y control de redirecciones.
 *   - limes (latín): cotas máximas de bytes, saltos y lote.
 *   - chronos (griego): temporizadores y latencias de cada paso HTTP.
 *   - pharos (griego): sonda de alcanzabilidad HEAD / Range.
 *   - kryptos (griego): obtención de manifiestos SHA256SUMS y sufijos `.sha256`.
 *   - fons / nexus (latín): fuente upstream y cadena de enlaces.
 * ============================================================================
 */

import 'dotenv/config';
import {barrer,preguntar} from './quick/lib/server.ts';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import type {
  CandidateProbeResult,
  CatalogBundle,
  CatalogEntry,
  CatalogSweepItemResult,
  CrawlRunResult,
  CrawlTraceStep,
  CrawlerBundle,
  CrawlerLevel,
  DiscoveredVariant,
  DownloadSlot,
  DownloadSource,
} from './src/types/aux.ts';
import {
  buildEffectiveAllowedHosts,
  compareVersionStrings,
  isPrivateOrReservedIp,
  matchArtifactsToSlots,
  matchCandidateToSlot,
  parseAlpineReleasesYaml,
  parseArchReleasesJson,
  parseArtifactHtml,
  parseChecksumIndex,
  parseFedoraReleasesJson,
  parseGentooLatest,
  parseGithubReleaseJson,
  parseMetalinkXml,
  parseSha256Sums,
  parseSourceForgeRss,
  pythonRegexToJs,
  validatePublicCrawlUrl,
  type RawDiscoveredItem,
} from './src/lib/crawler.ts';
import {
  clasificarCategoriaRecurso,
  construirAnfitrionesCatalogo,
  derivarUrlIndicePadre,
  descubrirVariantesDeIndice,
  esArtefactoDescargable,
  parseIpxeMenuScript,
  type CategoriaCatalogo,
} from './src/lib/variants.ts';
import { PHAROS_ASK_JEEVES } from './src/lib/edition.ts';
import {
  buscarCandidatosCatalogo,
  construirSnippetsCliente,
  extraerJsonDeTextoIa,
  extraerTextoDeRespuestaProveedor,
  sanearRecomendacionesIa,
  type ModeloLocalExcalibur,
  type ModoMotorIa,
  type PerfilModeloAskJeeves,
  type PoliticaServicioModelos,
  type ProveedorApiOrigen,
} from './src/lib/aiCatalog.ts';
import {
  anexarRegistroCrawl,
  anexarRegistroMenu,
  crearTabulariumVacio,
  debeRegistrarOperacion,
  type EstadoTabularium,
  type PoliticaRegistroAux,
} from './src/lib/registry.ts';

// ---------------------------------------------------------------------------
// Carga de configuración maestra (`aux.config.json`) y datos del catálogo
// ---------------------------------------------------------------------------

const rutaArchivoActual = fileURLToPath(import.meta.url);
const directorioRaiz = path.dirname(rutaArchivoActual);

/** Estructura tipada de la configuración maestra `/aux.config.json`. */
interface AuxConfigMaestra {
  edition: {
    domain: string;
    public_origin: string;
    default_mode: 'standalone';
    parent_portal: string;
    aux_portal: string;
    service_id: string;
    crawler_rank: string;
    product_name: string;
    tagline: string;
  };
  server: {
    default_port: number;
    bind_host: string;
    trust_proxy_hops: number;
    json_body_limit: string;
    public_get_cache_seconds: number;
    public_get_cors_origin: string;
  };
  crawler: {
    user_agent: string;
    request_timeout_ms: number;
    max_response_bytes: number;
    max_redirect_hops: number;
    max_sources_per_batch: number;
    max_catalog_entries_per_chunk: number;
    catalog_concurrency: number;
    default_depth_level: number;
    discover_variants_by_default: boolean;
    api_catalog_default_limit: number;
    api_catalog_max_limit: number;
    max_catalog_search_chars: number;
    range_probe_bytes: number;
    checksum_suffix_probe_limit: number;
    deep_verify_variant_limit: number;
  };
  ai_engine: {
    enabled: boolean;
    default_engine: ModoMotorIa;
    engines: ModoMotorIa[];
    model: string;
    thinking_level: 'low' | 'medium' | 'high';
    store_interactions: boolean;
    request_timeout_ms: number;
    min_query_chars: number;
    max_query_chars: number;
    max_architecture_chars: number;
    max_candidates: number;
    max_per_family: number;
    max_recommendations: number;
    max_reference_ipxe_recipes: number;
    api_key_env_var: string;
  };
  model_catalog: {
    version: string;
    source_url: string;
    updated_at: string;
    default_profile: PerfilModeloAskJeeves;
    default_local_model_id: string;
    default_api_family_id: string;
    local_gateway_url: string;
    local_gateway_env_var: string;
    local_gateway_token_env_var: string;
    context_window_tokens: number;
    min_context_tokens: number;
    max_context_tokens_cap: number;
    min_output_tokens: number;
    default_max_output_tokens: number;
    max_output_tokens_cap: number;
    default_temperature: number;
    min_temperature: number;
    max_temperature: number;
    default_top_p: number;
    min_top_p: number;
    max_top_p: number;
    max_custom_instruction_chars: number;
    reference_ram_gb: number;
    anthropic_api_version: string;
    gemini_rest_path_template: string;
    exact_model_id_pattern: string;
    auto_engine_switch: boolean;
    service_policy: PoliticaServicioModelos;
    local_models: ModeloLocalExcalibur[];
    api_providers: ProveedorApiOrigen[];
  };
  security: {
    refuse_https_downgrade: boolean;
    block_private_and_loopback_ips: boolean;
    strict_source_allowlist: boolean;
    server_side_catalog_lookup_only: boolean;
    block_ipxe_shell_metacharacters: boolean;
  };
  registry: PoliticaRegistroAux;
}

/** Carga única de la configuración maestra documentada `/aux.config.json`. */
const auxConfig: AuxConfigMaestra = JSON.parse(
  fs.readFileSync(path.resolve(directorioRaiz, 'aux.config.json'), 'utf-8'),
);

/** Política efectiva del registro compartido (si paga el cliente nunca se registra). */
const POLITICA_REGISTRO_AUX: PoliticaRegistroAux = {
  enabled: auxConfig.registry?.enabled ?? true,
  storage_file: auxConfig.registry?.storage_file || 'data/aux-registry.json',
  record_crawls: auxConfig.registry?.record_crawls ?? true,
  record_ipxe_menus: auxConfig.registry?.record_ipxe_menus ?? true,
  record_client_paid_api: false, // Invariante estricta: tráfico pagado por el cliente jamás se guarda
  max_crawl_records: Math.max(100, auxConfig.registry?.max_crawl_records ?? 5000),
  max_menu_records: Math.max(100, auxConfig.registry?.max_menu_records ?? 2000),
};

// systemd supplies a dedicated writable state directory when the code tree is read-only.
const rutaArchivoRegistro = path.resolve(process.env.AUX_STATE_DIR || directorioRaiz, POLITICA_REGISTRO_AUX.storage_file);

function cargarTabulariumDisco(): EstadoTabularium {
  try {
    if (fs.existsSync(rutaArchivoRegistro)) {
      const parsed = JSON.parse(fs.readFileSync(rutaArchivoRegistro, 'utf-8')) as Partial<EstadoTabularium>;
      const crawls = Array.isArray(parsed.crawls) ? parsed.crawls.slice(0, POLITICA_REGISTRO_AUX.max_crawl_records) : [];
      const menus = Array.isArray(parsed.menus) ? parsed.menus.slice(0, POLITICA_REGISTRO_AUX.max_menu_records) : [];
      return {
        schema: 'aux-registry-v1',
        updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : new Date().toISOString(),
        policy: POLITICA_REGISTRO_AUX,
        totals: { crawls: crawls.length, menus: menus.length },
        crawls,
        menus,
      };
    }
  } catch {
    // Si el archivo aún no existe o está corrupto, inicializa vacío sin romper el servidor
  }
  return crearTabulariumVacio(POLITICA_REGISTRO_AUX);
}

let tabulariumAux: EstadoTabularium = cargarTabulariumDisco();

function persistirTabulariumDisco(): void {
  // Fixture requests must never pollute a deployed audit log.
  if(process.env.NODE_TEST_CONTEXT)return
  try {
    fs.mkdirSync(path.dirname(rutaArchivoRegistro), { recursive: true });
    fs.writeFileSync(rutaArchivoRegistro+'.tmp', JSON.stringify(tabulariumAux), {mode:0o600});
    fs.renameSync(rutaArchivoRegistro+'.tmp',rutaArchivoRegistro);
  } catch {
    // Mantiene la copia en memoria si el sistema de archivos es de solo lectura
  }
}

function registrarCrawlServicio(entrada: Parameters<typeof anexarRegistroCrawl>[1]): void {
  const decision = debeRegistrarOperacion('service', 'crawl', POLITICA_REGISTRO_AUX);
  if (!decision.permitido) return;
  tabulariumAux = anexarRegistroCrawl(tabulariumAux, entrada);
  persistirTabulariumDisco();
}

function registrarMenuServicio(entrada: Parameters<typeof anexarRegistroMenu>[1]): void {
  const decision = debeRegistrarOperacion('service', 'menu', POLITICA_REGISTRO_AUX);
  if (!decision.permitido) return;
  tabulariumAux = anexarRegistroMenu(tabulariumAux, entrada);
  persistirTabulariumDisco();
}

/** Modelo Gemini del Motor AI de Ask-Jeeves (Interactions API). */
const MODELO_IA_ASK_JEEVES = auxConfig.ai_engine.model;

/** Expresión regular compilada desde `aux.config.json` para validar IDs de modelo Origin API. */
const PATRON_MODELO_EXACTO = new RegExp(
  auxConfig.model_catalog.exact_model_id_pattern || '^[a-zA-Z0-9._:/-]{2,96}$',
);

/** Lee una variable de entorno de clave API descartando valores placeholder vacíos. */
function obtenerClaveProveedor(nombreVariable: string): string | null {
  if (!auxConfig.ai_engine.enabled) return null;
  const valor = process.env[nombreVariable]?.trim();
  if (!valor || valor === 'MY_GEMINI_API_KEY' || valor.startsWith('YOUR_')) return null;
  return valor;
}

let clienteIaCompartido: GoogleGenAI | null = null;

/** Devuelve el cliente compartido de GoogleGenAI en servidor si existe clave válida. */
function obtenerClienteIa(): GoogleGenAI | null {
  const nombreVarClave = auxConfig.ai_engine.api_key_env_var || 'GEMINI_API_KEY';
  const clave = obtenerClaveProveedor(nombreVarClave);
  if (!clave) return null;
  if (!clienteIaCompartido) {
    clienteIaCompartido = new GoogleGenAI({
      apiKey: clave,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return clienteIaCompartido;
}

/** Construye la ficha pública del catálogo de modelos (`ask-jeeves.pro` v0.1.7) sin exponer secretos. */
function construirRespuestaCatalogoModelos() {
  const mc = auxConfig.model_catalog;
  return {
    version: mc.version,
    source_url: mc.source_url,
    updated_at: mc.updated_at,
    default_profile: mc.default_profile,
    default_local_model_id: mc.default_local_model_id,
    default_api_family_id: mc.default_api_family_id,
    context_window_tokens: mc.context_window_tokens,
    min_context_tokens: mc.min_context_tokens,
    max_context_tokens_cap: mc.max_context_tokens_cap,
    min_output_tokens: mc.min_output_tokens,
    default_max_output_tokens: mc.default_max_output_tokens,
    max_output_tokens_cap: mc.max_output_tokens_cap,
    default_temperature: mc.default_temperature,
    min_temperature: mc.min_temperature,
    max_temperature: mc.max_temperature,
    default_top_p: mc.default_top_p,
    min_top_p: mc.min_top_p,
    max_top_p: mc.max_top_p,
    max_custom_instruction_chars: mc.max_custom_instruction_chars,
    reference_ram_gb: mc.reference_ram_gb,
    auto_engine_switch: mc.auto_engine_switch,
    service_policy: mc.service_policy,
    local_gateway: {
      url: mc.local_gateway_url,
      env_var: mc.local_gateway_env_var,
      token_configured: false,
      auth_scheme: 'Basic',
    },
    local_models: mc.local_models,
    api_providers: mc.api_providers.map((p) => ({
      ...p,
      configured: Boolean(obtenerClaveProveedor(p.api_key_env_var)),
    })),
  };
}

/** Carga única de las 46 fuentes oficiales y 71 ranuras de `crawler_sources.json`. */
const paqueteRastreador: CrawlerBundle = JSON.parse(
  fs.readFileSync(path.resolve(directorioRaiz, 'src/data/crawler_sources.json'), 'utf-8'),
);

/** Carga única de las 685+ entradas oficiales de `catalog.json` para barrido completo. */
const paqueteCatalogo: CatalogBundle = JSON.parse(
  fs.readFileSync(path.resolve(directorioRaiz, 'src/data/catalog.json'), 'utf-8'),
);

/** Índices O(1) del catálogo servidor para búsqueda estricta por ID (sin URLs libres). */
const mapaCatalogoPorId = new Map<string, CatalogEntry>(
  paqueteCatalogo.entries.map((codex) => [codex.id, codex]),
);
const urlsCatalogoConocidas = new Set<string>(
  paqueteCatalogo.entries.map((codex) => codex.original_url.trim()).filter(Boolean),
);
const nombresCatalogoConocidos = new Set<string>(
  paqueteCatalogo.entries
    .map((codex) => {
      try {
        return (new URL(codex.original_url).pathname.split('/').pop() || '').toLowerCase();
      } catch {
        return '';
      }
    })
    .filter(Boolean),
);

/** Identificador User-Agent configurado en `aux.config.json`. */
const AGENTE_USUARIO_AUX = auxConfig.crawler.user_agent;

/** Tiempo máximo permitido por petición HTTP individual (ms, desde `aux.config.json`). */
const CHRONOS_LIMITE_PETICION_MS = auxConfig.crawler.request_timeout_ms;

/** Cota máxima de cuerpo para metadatos de índices y sumas (bytes, desde `aux.config.json`). */
const LIMES_CUERPO_BYTES = auxConfig.crawler.max_response_bytes;

/** Número máximo de saltos HTTP 3xx permitidos por petición. */
const LIMES_SALTOS_REDIRECCION = auxConfig.crawler.max_redirect_hops;

/** Número máximo de fuentes permitidas por lote interactivo. */
const LIMES_LOTE_FUENTES = auxConfig.crawler.max_sources_per_batch;

/** Número máximo de entradas del catálogo completo por bloque de barrido. */
const LIMES_LOTE_CATALOGO = Math.max(1, auxConfig.crawler.max_catalog_entries_per_chunk);

/** Concurrencia máxima en el barrido paralelo del catálogo completo. */
const LIMES_CONCURRENCIA_CATALOGO = Math.max(1, auxConfig.crawler.catalog_concurrency);

/** Puerto de escucha (configurable vía `PORT` o `aux.config.json`). */
const PUERTO_SERVIDOR =
  Number(process.env.PORT) > 0 ? Number(process.env.PORT) : auxConfig.server.default_port;

/** Interfaz de escucha del servidor Express (desde `aux.config.json`). */
const HOST_ESCUCHA = process.env.AUX_BIND_HOST || auxConfig.server.bind_host || '0.0.0.0';

/** Origen público anunciado en manifiestos y robots.txt del rastreador independiente. */
const ORIGEN_PUBLICO_CRAWLER = (
  process.env.PUBLIC_CRAWLER_ORIGIN ||
  auxConfig.edition.public_origin ||
  PHAROS_ASK_JEEVES.origen
).replace(/\/$/, '');

/** Precalcula cobertura por ecosistema y familias para el manifiesto público Ask-Jeeves Crawler. */
const totalFamiliasCatalogo = new Set(paqueteCatalogo.entries.map((e) => e.family)).size;
const coberturaPorCategoria = paqueteCatalogo.entries.reduce<Record<string, number>>((acum, codex) => {
  const cat = clasificarCategoriaRecurso(codex);
  acum[cat] = (acum[cat] || 0) + 1;
  return acum;
}, {});
const formatosAdaptadorUnicos = Array.from(
  new Set(paqueteRastreador.download_sources.map((f) => f.format)),
).sort();

// ---------------------------------------------------------------------------
// Fase I: Guardián DNS y transporte HTTP acotado (Custos & Pharos)
// ---------------------------------------------------------------------------

/**
 * Resuelve todos los registros A/AAAA del anfitrión y garantiza que ninguno
 * apunte a direcciones privadas, loopback, link-local o reservadas.
 */
async function custosVerificarDnsPublico(anfitrion: string): Promise<void> {
  const registros = await dns.lookup(anfitrion, { all: true });
  if (!registros || registros.length === 0) {
    throw new Error(`DNS resolution failed for "${anfitrion}".`);
  }
  for (const registro of registros) {
    if (isPrivateOrReservedIp(registro.address)) {
      throw new Error(`Blocked non-public address (${registro.address}) resolved for "${anfitrion}".`);
    }
  }
}

/** Resultado normalizado de una petición HTTP segura y acotada. */
interface RespuestaAcotadaHttp {
  status: number;
  finalUrl: string;
  contentType: string;
  contentLength: number | null;
  etag: string | null;
  text: string;
  elapsedMs: number;
}

/**
 * Ejecuta una petición HTTP/HTTPS con verificación SSRF en cada salto,
 * rechazo de degradaciones HTTPS -> HTTP, timeout de 10 s y tope de 4 MiB.
 */
async function peticionAcotadaSegura(
  urlInicial: string,
  opciones: {
    method: 'HEAD' | 'GET';
    allowedHosts?: string[];
    rangeBytes?: boolean;
  },
): Promise<RespuestaAcotadaHttp> {
  const chronosInicio = Date.now();
  let nexusActual = urlInicial;
  let saltos = 0;

  while (saltos <= LIMES_SALTOS_REDIRECCION) {
    const urlValidada = validatePublicCrawlUrl(nexusActual, opciones.allowedHosts);
    await custosVerificarDnsPublico(urlValidada.hostname);

    const cabeceras: Record<string, string> = {
      'User-Agent': AGENTE_USUARIO_AUX,
      Accept: '*/*',
    };
    if (opciones.rangeBytes) {
      cabeceras.Range = `bytes=0-${auxConfig.crawler.range_probe_bytes}`;
    }

    // Keep the deadline alive until the last metadata byte arrives.
    const respuesta = await fetch(urlValidada.toString(), {
      method: opciones.method, headers: cabeceras, redirect: 'manual',
      signal: AbortSignal.timeout(CHRONOS_LIMITE_PETICION_MS),
    });

    // Gestión manual de redirecciones HTTP 3xx
    if (respuesta.status >= 300 && respuesta.status < 400) {
      const ubicacion = respuesta.headers.get('location');
      if (respuesta.body) {
        await respuesta.body.cancel().catch(() => {});
      }
      if (!ubicacion) {
        return {
          status: respuesta.status,
          finalUrl: urlValidada.toString(),
          contentType: respuesta.headers.get('content-type') || '',
          contentLength: null,
          etag: respuesta.headers.get('etag'),
          text: '',
          elapsedMs: Date.now() - chronosInicio,
        };
      }
      const siguienteNexus = new URL(ubicacion, urlValidada).toString();
      if (urlValidada.protocol === 'https:' && !siguienteNexus.startsWith('https://')) {
        throw new Error('HTTPS downgrade refused during redirect.');
      }
      // Valida el destino del salto contra la misma política estricta
      validatePublicCrawlUrl(siguienteNexus, opciones.allowedHosts);
      nexusActual = siguienteNexus;
      saltos += 1;
      continue;
    }

    const tipoContenido = respuesta.headers.get('content-type') || '';
    const etag = respuesta.headers.get('etag');
    let tamanoTotal: number | null = null;

    // Prioriza el tamaño total anunciado en `Content-Range` cuando se usa sonda 512 B
    const rangoContenido = respuesta.headers.get('content-range');
    if (rangoContenido && rangoContenido.includes('/')) {
      const totalAnunciado = rangoContenido.split('/').pop() || '';
      if (/^\d+$/.test(totalAnunciado)) tamanoTotal = Number(totalAnunciado);
    }
    const cabeceraLongitud = respuesta.headers.get('content-length');
    if (tamanoTotal === null && cabeceraLongitud && /^\d+$/.test(cabeceraLongitud)) {
      tamanoTotal = Number(cabeceraLongitud);
    }

    // Lectura acotada del cuerpo exclusivamente en GET de metadatos (sin Range)
    let textoCuerpo = '';
    if (opciones.method === 'GET' && !opciones.rangeBytes && respuesta.body) {
      // Corte temprano si la cabecera ya excede la cota de seguridad de 4 MiB
      if (tamanoTotal !== null && tamanoTotal > LIMES_CUERPO_BYTES) {
        await respuesta.body.cancel().catch(() => {});
        throw new Error(`Metadata response advertised ${tamanoTotal} bytes, exceeding ${LIMES_CUERPO_BYTES} byte cap.`);
      }
      const lector = respuesta.body.getReader();
      const fragmentos: Uint8Array[] = [];
      let bytesAcumulados = 0;

      while (true) {
        const { done, value } = await lector.read();
        if (done) break;
        if (value) {
          bytesAcumulados += value.byteLength;
          if (bytesAcumulados > LIMES_CUERPO_BYTES) {
            await lector.cancel().catch(() => {});
            throw new Error(`Metadata response exceeded ${LIMES_CUERPO_BYTES} byte safety cap.`);
          }
          fragmentos.push(value);
        }
      }
      textoCuerpo = Buffer.concat(fragmentos).toString('utf-8');
    } else if (respuesta.body) {
      await respuesta.body.cancel().catch(() => {});
    }

    return {
      status: respuesta.status,
      finalUrl: urlValidada.toString(),
      contentType: tipoContenido,
      contentLength: tamanoTotal,
      etag,
      text: textoCuerpo,
      elapsedMs: Date.now() - chronosInicio,
    };
  }

  throw new Error(`Exceeded maximum redirect depth (${LIMES_SALTOS_REDIRECCION}).`);
}

/**
 * Sonda ligera de alcanzabilidad (`pharos`): ejecuta `HEAD` y solo recurre a
 * `GET` con `Range: bytes=0-511` si el servidor responde `405` o `501`.
 */
async function pharosSondearCabecera(
  urlObjetivo: string,
  anfitrionesPermitidos?: string[],
): Promise<{
  status: number;
  finalUrl: string;
  contentType: string;
  sizeBytes: number | null;
  etag: string | null;
  elapsedMs: number;
  methodUsed: 'HEAD' | 'RANGE';
}> {
  const resultadoHead = await peticionAcotadaSegura(urlObjetivo, {
    method: 'HEAD',
    allowedHosts: anfitrionesPermitidos,
  });

  if (resultadoHead.status === 405 || resultadoHead.status === 501) {
    const resultadoRango = await peticionAcotadaSegura(urlObjetivo, {
      method: 'GET',
      allowedHosts: anfitrionesPermitidos,
      rangeBytes: true,
    });
    return {
      status: resultadoRango.status,
      finalUrl: resultadoRango.finalUrl,
      contentType: resultadoRango.contentType,
      sizeBytes: resultadoRango.contentLength,
      etag: resultadoRango.etag,
      elapsedMs: resultadoHead.elapsedMs + resultadoRango.elapsedMs,
      methodUsed: 'RANGE',
    };
  }

  return {
    status: resultadoHead.status,
    finalUrl: resultadoHead.finalUrl,
    contentType: resultadoHead.contentType,
    sizeBytes: resultadoHead.contentLength,
    etag: resultadoHead.etag,
    elapsedMs: resultadoHead.elapsedMs,
    methodUsed: 'HEAD',
  };
}

// ---------------------------------------------------------------------------
// Fase II: Orquestador de rastreo por fuente y nivel C:0–C:3
// ---------------------------------------------------------------------------

/**
 * Ejecuta el ciclo completo de rastreo sobre una fuente oficial `fons` y sus
 * ranuras declaradas según la profundidad `nivel` (`0..3`).
 * Ante cualquier error de red o formato, aborta de forma limpia sin alterar
 * el catálogo previo (invariante de conservación de AUX 8.0.1).
 */
async function ejecutarRastreoFuente(
  fons: DownloadSource,
  ranuras: DownloadSlot[],
  nivel: CrawlerLevel,
): Promise<CrawlRunResult> {
  const marcaInicioIso = new Date().toISOString();
  const chronosInicio = Date.now();
  const trazaHttp: CrawlTraceStep[] = [];
  const anfitrionesEfectivos = buildEffectiveAllowedHosts(fons);

  // Nivel C:0 — Modo desactivado (inspección de plan en seco, 0 tráfico de red)
  if (nivel === 0) {
    trazaHttp.push({
      step: 'Plan inspection (C:0 disabled)',
      url: fons.url,
      method: 'DRY-RUN',
      http_status: null,
      elapsed_ms: 0,
      status: 'skipped',
      detail: `Crawler level 0 disables network requests. Format "${fons.format}", ${ranuras.length} slot(s), allowed hosts: ${anfitrionesEfectivos.join(', ')}.`,
    });
    return {
      source_id: fons.id,
      format: fons.format,
      level: nivel,
      started_at: marcaInicioIso,
      elapsed_ms: Date.now() - chronosInicio,
      status: 'dry-run',
      summary: `Dry-run plan only (C:0): ${ranuras.length} declared slot(s), zero network calls.`,
      trace: trazaHttp,
      artifacts: [],
      matched_slots: 0,
      total_slots: ranuras.length,
    };
  }

  try {
    // Nivel C:1 — Solo comprobación de alcanzabilidad (HEAD / Range 512B)
    if (nivel === 1) {
      const sonda = await pharosSondearCabecera(fons.url, anfitrionesEfectivos);
      const alcanzable = sonda.status >= 200 && sonda.status < 300;
      trazaHttp.push({
        step: 'Source reachability probe (C:1)',
        url: fons.url,
        method: sonda.methodUsed,
        http_status: sonda.status,
        final_url: sonda.finalUrl,
        content_type: sonda.contentType,
        elapsed_ms: sonda.elapsedMs,
        status: alcanzable ? 'ok' : 'warning',
        detail: alcanzable
          ? `Upstream source reachable (HTTP ${sonda.status}, ${sonda.contentType || 'no content-type'}).`
          : `Source returned HTTP ${sonda.status}.`,
      });
      return {
        source_id: fons.id,
        format: fons.format,
        level: nivel,
        started_at: marcaInicioIso,
        elapsed_ms: Date.now() - chronosInicio,
        status: alcanzable ? 'ok' : 'partial',
        summary: alcanzable
          ? `C:1 verified HTTP ${sonda.status} on ${new URL(sonda.finalUrl).hostname} in ${sonda.elapsedMs} ms.`
          : `C:1 received HTTP ${sonda.status} from upstream source.`,
        trace: trazaHttp,
        artifacts: [],
        matched_slots: 0,
        total_slots: ranuras.length,
      };
    }

    // Niveles C:2 y C:3 — Descarga de índice de metadatos, adaptador léxico y sumas SHA-256
    let descubiertos: RawDiscoveredItem[] = [];
    let radixIndiceUrl = fons.url;

    if (fons.format === 'fixed') {
      descubiertos = (fons.artifacts || []).map((artefacto) => ({
        filename: artefacto.original_url.split('/').pop() || 'artifact',
        original_url: artefacto.original_url,
        release: artefacto.release || fons.release,
        sha256: artefacto.sha256 || null,
      }));
      trazaHttp.push({
        step: 'Load fixed manifest declarations',
        url: fons.url,
        method: 'DRY-RUN',
        http_status: 200,
        elapsed_ms: 0,
        status: 'ok',
        detail: `Loaded ${descubiertos.length} declared upstream artifact(s).`,
      });
    } else if (fons.format === 'html-walk') {
      const respRaiz = await peticionAcotadaSegura(fons.url, {
        method: 'GET',
        allowedHosts: anfitrionesEfectivos,
      });
      trazaHttp.push({
        step: 'Fetch root archive directory',
        url: fons.url,
        method: 'GET',
        http_status: respRaiz.status,
        final_url: respRaiz.finalUrl,
        content_type: respRaiz.contentType,
        elapsed_ms: respRaiz.elapsedMs,
        status: respRaiz.status === 200 ? 'ok' : 'error',
        detail: `Fetched archive index (${respRaiz.text.length} bytes).`,
      });
      if (respRaiz.status !== 200) {
        throw new Error(`Root archive index returned HTTP ${respRaiz.status}.`);
      }

      const logosDirectorio = fons.directory_pattern ? pythonRegexToJs(`${fons.directory_pattern}/?`) : null;
      const directorios = parseArtifactHtml(respRaiz.text, respRaiz.finalUrl)
        .filter((dir) => !logosDirectorio || logosDirectorio.test(dir.filename))
        .sort((a, b) => compareVersionStrings(b.filename, a.filename));

      if (directorios.length === 0) {
        throw new Error('No matching release directories found in html-walk index.');
      }

      const subdirectorioObjetivo = new URL(
        fons.subdirectory || '',
        `${directorios[0].original_url.replace(/\/?$/, '/')}`,
      ).toString();
      const respSub = await peticionAcotadaSegura(subdirectorioObjetivo, {
        method: 'GET',
        allowedHosts: anfitrionesEfectivos,
      });
      radixIndiceUrl = respSub.finalUrl;
      trazaHttp.push({
        step: `Walk into latest release (${directorios[0].filename})`,
        url: subdirectorioObjetivo,
        method: 'GET',
        http_status: respSub.status,
        final_url: respSub.finalUrl,
        elapsed_ms: respSub.elapsedMs,
        status: respSub.status === 200 ? 'ok' : 'error',
        detail: `Parsed release directory (${respSub.text.length} bytes).`,
      });
      if (respSub.status < 200 || respSub.status >= 300) {
        throw new Error(`Release subdirectory returned HTTP ${respSub.status}.`);
      }
      descubiertos = parseArtifactHtml(respSub.text, respSub.finalUrl);
    } else {
      const respIndice = await peticionAcotadaSegura(fons.url, {
        method: 'GET',
        allowedHosts: anfitrionesEfectivos,
      });
      radixIndiceUrl = respIndice.finalUrl;
      trazaHttp.push({
        step: `Fetch ${fons.format} index`,
        url: fons.url,
        method: 'GET',
        http_status: respIndice.status,
        final_url: respIndice.finalUrl,
        content_type: respIndice.contentType,
        elapsed_ms: respIndice.elapsedMs,
        status: respIndice.status === 200 ? 'ok' : 'error',
        detail: `Retrieved ${respIndice.text.length} bytes (HTTP ${respIndice.status}).`,
      });
      if (respIndice.status < 200 || respIndice.status >= 300) {
        throw new Error(`Upstream index returned HTTP ${respIndice.status}.`);
      }

      switch (fons.format) {
        case 'artifact-html':
        case 'nixos-channel':
          descubiertos = parseArtifactHtml(respIndice.text, respIndice.finalUrl);
          break;
        case 'gentoo-latest':
          descubiertos = parseGentooLatest(respIndice.text, respIndice.finalUrl);
          break;
        case 'alpine-releases':
          descubiertos = parseAlpineReleasesYaml(respIndice.text, respIndice.finalUrl);
          break;
        case 'fedora-artifacts':
          descubiertos = parseFedoraReleasesJson(respIndice.text);
          break;
        case 'arch-releases':
          descubiertos = parseArchReleasesJson(respIndice.text, fons.artifact_base);
          break;
        case 'github-assets':
          descubiertos = parseGithubReleaseJson(respIndice.text);
          break;
        case 'artifact-rss':
          descubiertos = parseSourceForgeRss(respIndice.text);
          break;
        case 'checksum-index':
          descubiertos = parseChecksumIndex(respIndice.text, fons);
          break;
        case 'publisher-metalink':
          descubiertos = parseMetalinkXml(respIndice.text, fons);
          break;
        default:
          descubiertos = parseArtifactHtml(respIndice.text, respIndice.finalUrl);
      }
    }

    // Obtención de manifiesto oficial de sumas SHA-256 (`kryptos`) cuando se declara
    let tablaKryptos = new Map<string, string>();
    let urlFuenteKryptos: string | null = null;

    if (fons.checksums_url) {
      try {
        const respSumas = await peticionAcotadaSegura(fons.checksums_url, {
          method: 'GET',
          allowedHosts: anfitrionesEfectivos,
        });
        if (respSumas.status === 200) {
          tablaKryptos = parseSha256Sums(respSumas.text);
          urlFuenteKryptos = respSumas.finalUrl;
        }
        trazaHttp.push({
          step: 'Fetch official checksums manifest',
          url: fons.checksums_url,
          method: 'GET',
          http_status: respSumas.status,
          final_url: respSumas.finalUrl,
          elapsed_ms: respSumas.elapsedMs,
          status: respSumas.status === 200 ? 'ok' : 'warning',
          detail:
            respSumas.status === 200
              ? `Parsed ${tablaKryptos.size} SHA-256 digest(s) from official checksum file.`
              : `Checksum file returned HTTP ${respSumas.status}.`,
        });
      } catch (errorSumas) {
        trazaHttp.push({
          step: 'Fetch official checksums manifest',
          url: fons.checksums_url,
          method: 'GET',
          http_status: null,
          elapsed_ms: 0,
          status: 'warning',
          detail: errorSumas instanceof Error ? errorSumas.message : 'Unable to fetch checksums file.',
        });
      }
    } else if (fons.format === 'html-walk') {
      const urlSumasAuto = new URL('SHA256SUMS', radixIndiceUrl).toString();
      try {
        const respSumas = await peticionAcotadaSegura(urlSumasAuto, {
          method: 'GET',
          allowedHosts: anfitrionesEfectivos,
        });
        if (respSumas.status === 200) {
          tablaKryptos = parseSha256Sums(respSumas.text);
          urlFuenteKryptos = respSumas.finalUrl;
          trazaHttp.push({
            step: 'Fetch directory SHA256SUMS',
            url: urlSumasAuto,
            method: 'GET',
            http_status: 200,
            elapsed_ms: respSumas.elapsedMs,
            status: 'ok',
            detail: `Parsed ${tablaKryptos.size} SHA-256 digest(s).`,
          });
        }
      } catch {
        // Archivo SHA256SUMS opcional ausente en el subdirectorio
      }
    }

    const artefactosResueltos = matchArtifactsToSlots(
      descubiertos,
      ranuras,
      fons,
      tablaKryptos,
      urlFuenteKryptos,
    );

    // Soporte de `checksum_suffix` (ej. openSUSE `.sha256`) cuando un artefacto carece aún de huella
    if (fons.checksum_suffix && artefactosResueltos.length > 0) {
      for (const artefacto of artefactosResueltos.slice(0, auxConfig.crawler.checksum_suffix_probe_limit)) {
        if (artefacto.sha256) continue;
        const urlSufijo = `${artefacto.original_url}${fons.checksum_suffix}`;
        try {
          const respSufijo = await peticionAcotadaSegura(urlSufijo, {
            method: 'GET',
            allowedHosts: anfitrionesEfectivos,
          });
          if (respSufijo.status === 200) {
            const mapaSufijo = parseSha256Sums(respSufijo.text);
            const huellaDirecta =
              mapaSufijo.get(artefacto.filename) ||
              Array.from(mapaSufijo.values())[0] ||
              null;
            if (huellaDirecta) {
              artefacto.sha256 = huellaDirecta;
              artefacto.checksum_source = respSufijo.finalUrl;
            }
            trazaHttp.push({
              step: `Fetch checksum suffix (${fons.checksum_suffix})`,
              url: urlSufijo,
              method: 'GET',
              http_status: respSufijo.status,
              final_url: respSufijo.finalUrl,
              elapsed_ms: respSufijo.elapsedMs,
              status: huellaDirecta ? 'ok' : 'warning',
              detail: huellaDirecta
                ? `Verified SHA-256 suffix digest for ${artefacto.filename}.`
                : 'Suffix file reachable but contained no SHA-256 digest.',
            });
          }
        } catch {
          // El archivo de sufijo es complementario; si no está disponible no aborta el rastreo
        }
      }
    }

    // Nivel C:3 — Verificación profunda (HEAD/Range sobre cada URL de artefacto resuelto, máx. 6)
    if (nivel === 3 && artefactosResueltos.length > 0) {
      for (const artefacto of artefactosResueltos.slice(0, LIMES_LOTE_FUENTES)) {
        try {
          const sonda = await pharosSondearCabecera(artefacto.original_url, anfitrionesEfectivos);
          const codigoOk = sonda.status >= 200 && sonda.status < 300;
          const htmlInesperado = sonda.contentType.toLowerCase().includes('text/html');
          artefacto.http_status = sonda.status;
          artefacto.http_verified = codigoOk && !htmlInesperado;
          artefacto.http_elapsed_ms = sonda.elapsedMs;
          if (sonda.sizeBytes && !artefacto.size_bytes) artefacto.size_bytes = sonda.sizeBytes;
          trazaHttp.push({
            step: `Deep verify payload (${artefacto.filename})`,
            url: artefacto.original_url,
            method: sonda.methodUsed,
            http_status: sonda.status,
            final_url: sonda.finalUrl,
            content_type: sonda.contentType,
            elapsed_ms: sonda.elapsedMs,
            status: artefacto.http_verified ? 'ok' : 'warning',
            detail: htmlInesperado
              ? 'Warning: payload URL returned text/html instead of binary artifact.'
              : `HTTP ${sonda.status} · ${sonda.sizeBytes ? `${sonda.sizeBytes} B` : 'size header omitted'}`,
          });
        } catch (errorSonda) {
          artefacto.http_verified = false;
          trazaHttp.push({
            step: `Deep verify payload (${artefacto.filename})`,
            url: artefacto.original_url,
            method: 'HEAD',
            http_status: null,
            elapsed_ms: 0,
            status: 'warning',
            detail: errorSonda instanceof Error ? errorSonda.message : 'HEAD probe failed.',
          });
        }
      }
    }

    const ranurasEmparejadas = new Set(artefactosResueltos.map((a) => a.slot_id).filter(Boolean)).size;
    const estadoFinal =
      artefactosResueltos.length === 0
        ? 'partial'
        : ranuras.length > 0 && ranurasEmparejadas < ranuras.length
          ? 'partial'
          : 'ok';

    return {
      source_id: fons.id,
      format: fons.format,
      level: nivel,
      started_at: marcaInicioIso,
      elapsed_ms: Date.now() - chronosInicio,
      status: estadoFinal,
      summary:
        artefactosResueltos.length > 0
          ? `Resolved ${artefactosResueltos.length} artifact(s) across ${ranurasEmparejadas}/${ranuras.length || artefactosResueltos.length} slot(s) from ${descubiertos.length} index link(s).`
          : `Index reachable (${descubiertos.length} link(s)), but 0 items matched declared slot pattern(s).`,
      trace: trazaHttp,
      artifacts: artefactosResueltos,
      matched_slots: ranurasEmparejadas,
      total_slots: ranuras.length,
    };
  } catch (errorGeneral) {
    const mensajeError = errorGeneral instanceof Error ? errorGeneral.message : 'Unexpected crawler error.';
    trazaHttp.push({
      step: 'Crawl aborted (previous valid catalog preserved)',
      url: fons.url,
      method: 'GET',
      http_status: null,
      elapsed_ms: Date.now() - chronosInicio,
      status: 'error',
      detail: mensajeError,
    });
    return {
      source_id: fons.id,
      format: fons.format,
      level: nivel,
      started_at: marcaInicioIso,
      elapsed_ms: Date.now() - chronosInicio,
      status: 'error',
      summary: `Crawl failed: ${mensajeError}`,
      error: mensajeError,
      trace: trazaHttp,
      artifacts: [],
      matched_slots: 0,
      total_slots: ranuras.length,
    };
  }
}

// ---------------------------------------------------------------------------
// Fase II-B: Barrido del Catálogo Completo (367+ recursos) y Descubrimiento
// ---------------------------------------------------------------------------

/**
 * Analiza un índice upstream genérico según su URL y tipo MIME para descubrir
 * artefactos hermanos sin depender de un `download_source` preconfigurado.
 */
function analizarIndiceGenerico(
  texto: string,
  urlFinal: string,
  tipoContenido: string,
): RawDiscoveredItem[] {
  const urlMinus = urlFinal.toLowerCase();
  const mimeMinus = tipoContenido.toLowerCase();

  if (urlMinus.endsWith('.ipxe') || texto.trimStart().startsWith('#!ipxe')) {
    return parseIpxeMenuScript(texto, urlFinal);
  }
  if (urlMinus.includes('api.github.com/repos/') && urlMinus.includes('/releases')) {
    return parseGithubReleaseJson(texto);
  }
  if (urlMinus.endsWith('.yaml') || urlMinus.endsWith('.yml')) {
    return parseAlpineReleasesYaml(texto, urlFinal);
  }
  if (urlMinus.endsWith('.json') || mimeMinus.includes('application/json')) {
    try {
      return parseFedoraReleasesJson(texto);
    } catch {
      try {
        return parseArchReleasesJson(texto);
      } catch {
        return [];
      }
    }
  }
  if (urlMinus.endsWith('.txt') && urlMinus.includes('latest-')) {
    return parseGentooLatest(texto, urlFinal);
  }
  if (urlMinus.endsWith('.rss') || urlMinus.includes('/rss') || mimeMinus.includes('rss+xml') || mimeMinus.includes('application/xml')) {
    const rss = parseSourceForgeRss(texto);
    if (rss.length > 0) return rss;
  }
  return parseArtifactHtml(texto, urlFinal);
}

/**
 * Ejecuta un rastreo acotado y seguro sobre una entrada oficial de `catalog.json`,
 * verificando alcanzabilidad (`C:1`) y descubriendo variantes hermanas e índices
 * `SHA256SUMS` en su directorio/índice padre (`C:2`/`C:3`).
 */
async function ejecutarRastreoEntradaCatalogo(
  codex: CatalogEntry,
  nivel: CrawlerLevel,
  descubrirVariantes: boolean,
): Promise<CatalogSweepItemResult> {
  const marcaInicioIso = new Date().toISOString();
  const chronosInicio = Date.now();
  const anfitrionesPermitidos = construirAnfitrionesCatalogo(codex, paqueteRastreador.download_sources);
  const urlIndicePlaneada = derivarUrlIndicePadre(codex);

  if (nivel === 0) {
    return {
      entry_id: codex.id,
      name: codex.name,
      family: codex.family,
      architecture: codex.architecture,
      level: nivel,
      started_at: marcaInicioIso,
      elapsed_ms: Date.now() - chronosInicio,
      status: 'dry-run',
      http_status: null,
      size_bytes: codex.size_bytes || null,
      index_url: urlIndicePlaneada,
      index_links_scanned: 0,
      checksums_found: 0,
      discovered_sha256: null,
      variants: [],
      new_variants_count: 0,
      summary: `Dry-run (C:0): allowlist ${anfitrionesPermitidos.slice(0, 4).join(', ')}${anfitrionesPermitidos.length > 4 ? '…' : ''}.`,
    };
  }

  let estadoHttp: number | null = null;
  let urlFinal = codex.original_url;
  let tipoContenido = '';
  let tamanoBytes: number | null = codex.size_bytes || null;
  let estadoFinal: CatalogSweepItemResult['status'] = 'error';
  let errorPrincipal: string | undefined;

  const segmentoFinalOrig = (() => {
    try {
      return new URL(codex.original_url).pathname.split('/').filter(Boolean).pop() || '';
    } catch {
      return '';
    }
  })();
  const urlOrigMinus = codex.original_url.toLowerCase();
  const esperaHtml =
    codex.original_url.endsWith('/') ||
    codex.artifact_type === 'directory' ||
    codex.artifact_type === 'index' ||
    codex.artifact_type === 'menu' ||
    codex.kind === 'reference' ||
    urlOrigMinus.endsWith('.html') ||
    urlOrigMinus.endsWith('.htm') ||
    urlOrigMinus.endsWith('.php') ||
    urlOrigMinus.endsWith('/download') ||
    urlOrigMinus.endsWith('/downloads') ||
    (codex.artifact_type === 'manifest' && !esArtefactoDescargable(segmentoFinalOrig));

  try {
    const sonda = await pharosSondearCabecera(codex.original_url, anfitrionesPermitidos);
    estadoHttp = sonda.status;
    urlFinal = sonda.finalUrl;
    tipoContenido = sonda.contentType;
    if (sonda.sizeBytes !== null) tamanoBytes = sonda.sizeBytes;

    const esHtml = tipoContenido.toLowerCase().includes('text/html');
    if (sonda.status >= 200 && sonda.status < 300) {
      estadoFinal = esHtml && !esperaHtml ? 'unexpected-html' : 'reachable';
    } else if (sonda.status === 404 || sonda.status === 410) {
      estadoFinal = 'missing';
    } else {
      estadoFinal = 'error';
      errorPrincipal = `Upstream responded with HTTP ${sonda.status}.`;
    }
  } catch (errorSonda) {
    estadoFinal = 'error';
    errorPrincipal = errorSonda instanceof Error ? errorSonda.message : 'Unable to probe resource URL.';
  }

  let enlacesEscaneados = 0;
  let tablaKryptos = new Map<string, string>();
  let sha256Descubierto: string | null = null;
  let variantes: DiscoveredVariant[] = [];
  let urlIndiceUsada: string | null = urlIndicePlaneada;
  let index_warning:string|undefined
  const maxVariants=256


  // Fases C:2 y C:3 — Inspección del directorio/índice padre para descubrir variantes hermanas
  if (nivel >= 2 && descubrirVariantes && urlIndicePlaneada) {
    try {
      const respIndice = await peticionAcotadaSegura(urlIndicePlaneada, {
        method: 'GET',
        allowedHosts: anfitrionesPermitidos,
      });
      urlIndiceUsada = respIndice.finalUrl;
      if(!respIndice.text||respIndice.status<200||respIndice.status>=300)index_warning='Índice sin datos · HTTP '+respIndice.status


      if (respIndice.status >= 200 && respIndice.status < 300 && respIndice.text) {
        const elementosBrutos = analizarIndiceGenerico(
          respIndice.text,
          respIndice.finalUrl,
          respIndice.contentType,
        );
        enlacesEscaneados = elementosBrutos.length;

        // Si el índice enlaza a un manifiesto SHA256SUMS, extraer las sumas oficiales
        const enlaceSumas = elementosBrutos.find((item) =>
          /^(sha256sums|sha256sums\.txt|sha256sum|checksums?)$/i.test(item.filename.trim()),
        );
        if (enlaceSumas) {
          try {
            const respSumas = await peticionAcotadaSegura(enlaceSumas.original_url, {
              method: 'GET',
              allowedHosts: anfitrionesPermitidos,
            });
            if (respSumas.status === 200 && respSumas.text) {
              tablaKryptos = parseSha256Sums(respSumas.text);
            }
          } catch {
            // Manifiesto opcional no accesible
          }
        }

        // Busca SHA-256 para el propio recurso del catálogo si apareció en el manifiesto
        try {
          const nombreBase = new URL(codex.original_url).pathname.split('/').pop() || '';
          if (nombreBase && tablaKryptos.has(nombreBase)) {
            sha256Descubierto = tablaKryptos.get(nombreBase) || null;
          } else {
            const coincidenciaPropia = elementosBrutos.find(
              (item) => item.original_url.toLowerCase() === codex.original_url.toLowerCase() && item.sha256,
            );
            if (coincidenciaPropia?.sha256) sha256Descubierto = coincidenciaPropia.sha256;
          }
        } catch {
          // Ignorar si no tiene segmento de nombre
        }

        variantes = descubrirVariantesDeIndice(
          codex,
          elementosBrutos,
          urlsCatalogoConocidas,
          nombresCatalogoConocidos,
          tablaKryptos,
          respIndice.finalUrl,
          maxVariants+1,
        );
        if(variantes.length>maxVariants){
          variantes.length=maxVariants
          index_warning='Índice parcial · límite de '+maxVariants+' variantes'
        }


        // Nivel C:3 — Verifica mediante HEAD hasta N variantes nuevas descubiertas (según aux.config.json)
        if (nivel === 3 && variantes.length > 0) {
          const candidatasNuevas = variantes
            .filter((v) => !v.already_in_catalog && v.kind !== 'checksum-manifest')
            .slice(0, auxConfig.crawler.deep_verify_variant_limit);
          for (const variante of candidatasNuevas) {
            try {
              const sondaVar = await pharosSondearCabecera(variante.original_url, anfitrionesPermitidos);
              const esHtmlVar = sondaVar.contentType.toLowerCase().includes('text/html');
              variante.http_status = sondaVar.status;
              variante.http_verified = sondaVar.status >= 200 && sondaVar.status < 300 && !esHtmlVar;
              if (sondaVar.sizeBytes && !variante.size_bytes) {
                variante.size_bytes = sondaVar.sizeBytes;
              }
            } catch {
              variante.http_verified = false;
            }
          }
        }
      }
    } catch (error) {
      // An inaccessible directory does not mean the binary has disappeared.
      index_warning=error instanceof Error?error.message:'Índice no disponible'
    }
  }

  // Some publishers block directory browsing but expose a separate checksum file.
  if(nivel>=2 && descubrirVariantes && !sha256Descubierto && codex.checksum_source?.startsWith('https://') &&
      codex.checksum_source!==urlIndiceUsada && segmentoFinalOrig){
    try{
      const sums=await peticionAcotadaSegura(codex.checksum_source,{method:'GET',allowedHosts:anfitrionesPermitidos})
      if(sums.status===200){
        const table=parseSha256Sums(sums.text)
        sha256Descubierto=table.get(segmentoFinalOrig)||null
        for(const [name,hash] of table)tablaKryptos.set(name,hash)
        for(const v of variantes)if(!v.sha256&&table.has(v.filename))v.sha256=table.get(v.filename)!
      }
    }catch{ /* The link result is independent of optional manifest availability. */ }
  }
  const nuevasVariantes = variantes.filter((v) => !v.already_in_catalog).length;
  const resumen =
    estadoFinal === 'reachable'
      ? variantes.length > 0
        ? `HTTP ${estadoHttp} · ${variantes.length} sibling variant(s) discovered (${nuevasVariantes} new).`
        : `HTTP ${estadoHttp} reachable · ${enlacesEscaneados} index link(s) scanned.`
      : estadoFinal === 'unexpected-html'
        ? `HTTP ${estadoHttp} returned HTML landing page instead of direct binary.`
        : estadoFinal === 'missing'
          ? `HTTP ${estadoHttp} missing at upstream origin.`
          : errorPrincipal || `Crawl error (HTTP ${estadoHttp ?? 'N/A'}).`;

  return {
    entry_id: codex.id,
    name: codex.name,
    family: codex.family,
    architecture: codex.architecture,
    level: nivel,
    started_at: marcaInicioIso,
    elapsed_ms: Date.now() - chronosInicio,
    status: estadoFinal,
    http_status: estadoHttp,
    final_url: urlFinal,
    content_type: tipoContenido,
    size_bytes: tamanoBytes,
    index_url: urlIndiceUsada,
    index_warning,
    index_links_scanned: enlacesEscaneados,
    checksums_found: tablaKryptos.size,
    discovered_sha256: sha256Descubierto,
    variants: variantes,
    new_variants_count: nuevasVariantes,
    summary: resumen,
    error: errorPrincipal,
  };
}

// The second pass verifies every unique candidate once, including candidates beyond the preview limit.
export async function inspect(codex:CatalogEntry,nivel:CrawlerLevel,descubrir:boolean,diferir:boolean){
  const r=await ejecutarRastreoEntradaCatalogo(codex,diferir&&nivel===3?2:nivel,descubrir)
  return {...r,level:nivel}
}

/** Ejecutor de tareas asíncronas con concurrencia acotada para barridos rápidos. */
export async function ejecutarConConcurrencia<T, R>(
  elementos: T[],
  concurrenciaMaxima: number,
  trabajador: (elemento: T) => Promise<R>,
): Promise<R[]> {
  const resultados = new Array<R>(elementos.length);
  let cursor = 0;

  const bucleTrabajador = async () => {
    while (cursor < elementos.length) {
      const indice = cursor;
      cursor += 1;
      resultados[indice] = await trabajador(elementos[indice]);
    }
  };

  const cantidadHilos = Math.min(concurrenciaMaxima, elementos.length);
  await Promise.all(Array.from({ length: cantidadHilos }, () => bucleTrabajador()));
  return resultados;
}

// ---------------------------------------------------------------------------
// Fase III: Arranque del servidor Express y montaje de rutas API / Vite
// ---------------------------------------------------------------------------

async function iniciarServidorAux() {
  const aplicacion = express();
  // Confía en la capa de proxy inverso configurada en `aux.config.json`
  aplicacion.set('trust proxy', auxConfig.server.trust_proxy_hops);
  aplicacion.use(express.json({ limit: auxConfig.server.json_body_limit }));

  // Permite consumo CORS de solo lectura desde ask-jeeves.pro y clientes externos en endpoints GET públicos
  aplicacion.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      (req.path === '/api/health' ||
        req.path === '/api/config' ||
        req.path === '/api/ai/models' ||
        req.path === '/api/crawler/manifest' ||
        req.path === '/api/crawler/catalog' ||
        req.path === '/api/crawler/sources')
    ) {
      res.setHeader('Access-Control-Allow-Origin', auxConfig.server.public_get_cors_origin);
      res.setHeader('Cache-Control', `public, max-age=${auxConfig.server.public_get_cache_seconds}`);
    }
    next();
  });

  // Ruta 0A: Comprobación de salud para despliegues independientes (Caddy / Nginx / systemd)
  aplicacion.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: PHAROS_ASK_JEEVES.identificadorServicio,
      product: PHAROS_ASK_JEEVES.nombreProducto,
      project_number: PHAROS_ASK_JEEVES.rangoRastreador,
      domain: PHAROS_ASK_JEEVES.dominio,
      version: PHAROS_ASK_JEEVES.version,
      crawler_version: PHAROS_ASK_JEEVES.version,
      catalog_version: paqueteCatalogo.version,
      catalog_resources: paqueteCatalogo.entries.length,
      catalog_families: totalFamiliasCatalogo,
      declared_sources: paqueteRastreador.download_sources.length,
      declared_slots: paqueteRastreador.download_slots.length,
      weekly_proposal_date: paqueteCatalogo.weekly_proposal?.timestamp || null,
    });
  });

  // Ruta 0A-bis: Exposición pública de solo lectura de la configuración documentada (`aux.config.json`)
  aplicacion.get('/api/config', (_req, res) => {
    res.json(auxConfig);
  });

  // Ruta 0A-ter: Catálogo de integración de modelos sincronizado con ask-jeeves.pro v0.1.7 (sin secretos)
  aplicacion.get('/api/ai/models', (_req, res) => {
    res.json(construirRespuestaCatalogoModelos());
  });

  // Ruta 0B: Manifiesto de descubrimiento del primer rastreador oficial de Ask-Jeeves
  aplicacion.get('/api/crawler/manifest', (_req, res) => {
    res.json({
      schema: 'ask-jeeves-crawler-v1',
      crawler_rank: auxConfig.edition.crawler_rank,
      service: PHAROS_ASK_JEEVES.identificadorServicio,
      product: PHAROS_ASK_JEEVES.nombreProducto,
      project_number: PHAROS_ASK_JEEVES.rangoRastreador,
      tagline: PHAROS_ASK_JEEVES.lemaProducto,
      domain: PHAROS_ASK_JEEVES.dominio,
      origin: ORIGEN_PUBLICO_CRAWLER,
      ecosystem: {
        parent_portal: PHAROS_ASK_JEEVES.origenPadre,
        aux_project: PHAROS_ASK_JEEVES.origenAuxOficial,
        credits: 'https://www.alawise.es/1-s',
      },
      version: PHAROS_ASK_JEEVES.version,
      crawler_version: PHAROS_ASK_JEEVES.version,
      catalog_version: paqueteCatalogo.version,
      updated_at: paqueteCatalogo.updated_at,
      weekly_proposal: paqueteCatalogo.weekly_proposal
        ? {
            version: paqueteCatalogo.weekly_proposal.version,
            timestamp: paqueteCatalogo.weekly_proposal.timestamp,
            updated_count: paqueteCatalogo.weekly_proposal.updated_count,
            added_count: paqueteCatalogo.weekly_proposal.added_count,
          }
        : null,
      coverage: {
        catalog_resources: paqueteCatalogo.entries.length,
        families: totalFamiliasCatalogo,
        declared_sources: paqueteRastreador.download_sources.length,
        declared_slots: paqueteRastreador.download_slots.length,
        adapter_formats: formatosAdaptadorUnicos,
        categories: coberturaPorCategoria,
      },
      safety_contract: {
        server_side_catalog_lookup: auxConfig.security.server_side_catalog_lookup_only,
        metadata_cap_bytes: LIMES_CUERPO_BYTES,
        request_timeout_ms: CHRONOS_LIMITE_PETICION_MS,
        max_redirect_hops: LIMES_SALTOS_REDIRECCION,
        refuses_https_downgrade: auxConfig.security.refuse_https_downgrade,
        blocks_private_and_loopback_ips: auxConfig.security.block_private_and_loopback_ips,
      },
      ai_engine: {
        available: auxConfig.ai_engine.enabled && auxConfig.model_catalog.local_models.length > 0,
        availability_scope: 'configured_only',
        local_auth: 'Basic',
        endpoint: '/api/ai/ask',
        models_endpoint: '/api/ai/models',
        model_catalog_version: auxConfig.model_catalog.version,
        grounded_catalog_only: true,
        engines: auxConfig.ai_engine.engines,
      },
      endpoints: [
        { method: 'GET', path: '/api/health', description: 'Service liveness & catalog counts' },
        { method: 'GET', path: '/api/config', description: 'Documented runtime configuration (aux.config.json, no secrets)' },
        { method: 'GET', path: '/api/ai/models', description: 'Ask-Jeeves PRO v0.1.7 model integration catalog (1wise Excalibur + 7 Origin APIs)' },
        { method: 'GET', path: '/api/crawler/manifest', description: 'Ask-Jeeves Crawler capability manifest' },
        { method: 'GET', path: '/api/crawler/catalog', description: 'Paginated filterable catalog feed (?category=&family=&q=&limit=&offset=)' },
        { method: 'GET', path: '/api/crawler/sources', description: 'Declared upstream download sources and regex slots' },
        { method: 'POST', path: '/api/ai/ask', description: 'Catalog-grounded Ask-Jeeves AI discovery & iPXE Cookmaster' },
        { method: 'POST', path: '/api/ai/client-request', description: 'Build a catalog-grounded client-side curl request using local $API_KEY (no key sent to server)' },
        { method: 'POST', path: '/api/ai/validate-response', description: 'Validate raw client-side curl AI output against the authoritative AUX catalog' },
        { method: 'POST', path: '/api/crawler/catalog-sweep', description: 'Live bounded sweep & sibling variant discovery by catalog entryIds' },
        { method: 'POST', path: '/api/crawler/run', description: 'Live upstream adapter crawl for declared sources (C:0..C:3)' },
        { method: 'POST', path: '/api/crawler/probe-candidate', description: 'Bounded HTTPS candidate URL verifier & slot matcher' },
      ],
    });
  });

  // Ruta 0C: Feed JSON paginado y filtrable de los 685+ recursos del catálogo
  aplicacion.get('/api/crawler/catalog', (req, res) => {
    const filtroCategoria = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : 'all';
    const filtroFamilia = typeof req.query.family === 'string' ? req.query.family.trim().toLowerCase() : '';
    const aguja =
      typeof req.query.q === 'string'
        ? req.query.q.trim().toLowerCase().slice(0, auxConfig.crawler.max_catalog_search_chars)
        : '';
    const limiteDefecto = auxConfig.crawler.api_catalog_default_limit;
    const limiteMaximo = auxConfig.crawler.api_catalog_max_limit;
    const limiteCrudo = Number(req.query.limit ?? limiteDefecto);
    const desplazamientoCrudo = Number(req.query.offset ?? 0);
    const limite = Number.isFinite(limiteCrudo)
      ? Math.min(limiteMaximo, Math.max(1, Math.trunc(limiteCrudo)))
      : limiteDefecto;
    const desplazamiento =
      Number.isFinite(desplazamientoCrudo) && desplazamientoCrudo >= 0 ? Math.trunc(desplazamientoCrudo) : 0;

    const filtradas = paqueteCatalogo.entries.filter((codex) => {
      if (filtroCategoria && filtroCategoria !== 'all' && clasificarCategoriaRecurso(codex) !== filtroCategoria) {
        return false;
      }
      if (filtroFamilia && codex.family.toLowerCase() !== filtroFamilia) {
        return false;
      }
      if (aguja) {
        const pajar = `${codex.id} ${codex.name} ${codex.family} ${codex.release} ${codex.architecture} ${codex.original_url}`.toLowerCase();
        if (!pajar.includes(aguja)) return false;
      }
      return true;
    });

    const pagina = filtradas.slice(desplazamiento, desplazamiento + limite).map((codex) => ({
      id: codex.id,
      name: codex.name,
      family: codex.family,
      category: clasificarCategoriaRecurso(codex),
      release: codex.release,
      architecture: codex.architecture,
      artifact_type: codex.artifact_type,
      original_url: codex.original_url,
      sha256: codex.sha256 || null,
      size_bytes: codex.size_bytes,
      verified: codex.audit.verified,
    }));

    res.json({
      schema: 'aux-catalog-v8',
      crawler_version: PHAROS_ASK_JEEVES.version,
      version: paqueteCatalogo.version,
      domain: PHAROS_ASK_JEEVES.dominio,
      total: filtradas.length,
      limit: limite,
      offset: desplazamiento,
      entries: pagina,
    });
  });

  // Ruta 0D: robots.txt y sitemap.xml para indexación limpia en aux.ask-jeeves.pro
  aplicacion.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /api/crawler/manifest',
        'Allow: /api/crawler/catalog',
        'Disallow: /api/crawler/run',
        'Disallow: /api/crawler/catalog-sweep',
        'Disallow: /api/crawler/probe-candidate',
        `Sitemap: ${ORIGEN_PUBLICO_CRAWLER}/sitemap.xml`,
        `Host: ${PHAROS_ASK_JEEVES.dominio}`,
        '',
      ].join('\n'),
    );
  });

  aplicacion.get('/sitemap.xml', (_req, res) => {
    const fechaActualizacion = (paqueteCatalogo.updated_at || '2026-12-17').slice(0, 10);
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${ORIGEN_PUBLICO_CRAWLER}/</loc>
    <lastmod>${fechaActualizacion}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${ORIGEN_PUBLICO_CRAWLER}/api/crawler/manifest</loc>
    <lastmod>${fechaActualizacion}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${ORIGEN_PUBLICO_CRAWLER}/api/crawler/catalog</loc>
    <lastmod>${fechaActualizacion}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>
`,
    );
  });

  // Ruta 1: Listado de fuentes y ranuras declaradas
  aplicacion.get('/api/crawler/sources', (_req, res) => {
    res.json({
      version: paqueteRastreador.version,
      download_sources: paqueteRastreador.download_sources,
      download_slots: paqueteRastreador.download_slots,
    });
  });

  // Ruta 2: Ejecución en vivo del rastreador (lote deduplicado de 1..6 fuentes)
  aplicacion.post('/api/crawler/run', async (req, res) => {
    try {
      const cuerpo = req.body as { sourceIds?: unknown; level?: unknown };
      const listaCruda = Array.isArray(cuerpo?.sourceIds) ? cuerpo.sourceIds : [];
      const idsUnicos = Array.from(
        new Set(listaCruda.map((id) => String(id || '').trim()).filter(Boolean)),
      );
      const nivelSolicitado = Number(cuerpo?.level ?? 2);

      if (![0, 1, 2, 3].includes(nivelSolicitado)) {
        res.status(400).json({ error: 'Crawler level must be 0, 1, 2, or 3.' });
        return;
      }
      if (idsUnicos.length === 0 || idsUnicos.length > LIMES_LOTE_FUENTES) {
        res.status(400).json({ error: `Provide between 1 and ${LIMES_LOTE_FUENTES} sourceIds per crawl batch.` });
        return;
      }

      const mapaFuentes = new Map(paqueteRastreador.download_sources.map((f) => [f.id, f]));
      const resultados: CrawlRunResult[] = [];

      for (const idFuente of idsUnicos) {
        const fons = mapaFuentes.get(idFuente);
        if (!fons) {
          resultados.push({
            source_id: idFuente,
            format: 'unknown',
            level: nivelSolicitado as CrawlerLevel,
            started_at: new Date().toISOString(),
            elapsed_ms: 0,
            status: 'error',
            summary: `Unknown download_source "${idFuente}".`,
            error: `Unknown download_source "${idFuente}".`,
            trace: [],
            artifacts: [],
            matched_slots: 0,
            total_slots: 0,
          });
          continue;
        }
        const ranurasFuente = paqueteRastreador.download_slots.filter((r) => r.source_id === fons.id);
        const ejecucion = await ejecutarRastreoFuente(fons, ranurasFuente, nivelSolicitado as CrawlerLevel);
        resultados.push(ejecucion);
        if (nivelSolicitado > 0) {
          registrarCrawlServicio({
            kind: 'source-run',
            target_id: fons.id,
            family: fons.format,
            level: nivelSolicitado,
            status: ejecucion.status,
            http_status: ejecucion.trace.find((t) => t.http_status !== null)?.http_status ?? null,
            url: fons.url,
            discovered_variants: ejecucion.artifacts.length,
            summary: ejecucion.summary,
          });
        }
      }

      res.json({ version: paqueteRastreador.version, results: resultados });
    } catch (errorRuta) {
      res.status(500).json({ error: errorRuta instanceof Error ? errorRuta.message : 'Crawler execution failed.' });
    }
  });

  // Ruta 3: Verificador de URL candidata de reparación (`catalog_repair`)
  aplicacion.post('/api/crawler/probe-candidate', async (req, res) => {
    const chronosInicio = Date.now();
    const cuerpo = req.body as { url?: string; slotId?: string };
    const urlCruda = String(cuerpo?.url || '').trim();
    const ranuraForzadaId = cuerpo?.slotId ? String(cuerpo.slotId).trim() : undefined;

    if (!urlCruda) {
      res.status(400).json({ ok: false, error: 'Candidate URL is required.' });
      return;
    }

    try {
      const urlPublica = validatePublicCrawlUrl(urlCruda);
      const emparejamiento = matchCandidateToSlot(
        urlPublica.toString(),
        paqueteRastreador.download_slots,
        paqueteRastreador.download_sources,
        ranuraForzadaId || undefined,
      );

      const anfitrionesPermitidos = emparejamiento.source
        ? buildEffectiveAllowedHosts(emparejamiento.source)
        : undefined;

      if(!anfitrionesPermitidos?.length){
        res.status(400).json({error:'La URL debe coincidir con una fuente declarada.'});return
      }
      validatePublicCrawlUrl(urlPublica.toString(), anfitrionesPermitidos);
      const sonda = await pharosSondearCabecera(urlPublica.toString(), anfitrionesPermitidos);
      const esHtml = sonda.contentType.toLowerCase().includes('text/html');
      const verificado = (sonda.status === 200 || sonda.status === 206) && !esHtml;

      const respuestaSonda: CandidateProbeResult = {
        ok: verificado,
        url: urlPublica.toString(),
        final_url: sonda.finalUrl,
        matched_slot_id: emparejamiento.slot?.id || null,
        matched_source_id: emparejamiento.source?.id || null,
        extracted_release: emparejamiento.release,
        http_status: sonda.status,
        content_type: sonda.contentType,
        size_bytes: sonda.sizeBytes,
        etag: sonda.etag,
        elapsed_ms: Date.now() - chronosInicio,
        status: verificado
          ? 'reachable'
          : esHtml
            ? 'unexpected-html'
            : sonda.status === 404 || sonda.status === 410
              ? 'missing'
              : 'http-error',
        error: verificado
          ? undefined
          : esHtml
            ? 'Upstream returned text/html instead of a binary payload.'
            : `Upstream responded with HTTP ${sonda.status}.`,
      };
      registrarCrawlServicio({
        kind: 'candidate-probe',
        target_id: emparejamiento.slot?.id || emparejamiento.source?.id || urlPublica.hostname,
        family: emparejamiento.slot?.family || 'candidate',
        level: 1,
        status: respuestaSonda.status,
        http_status: sonda.status,
        url: sonda.finalUrl,
        discovered_variants: verificado ? 1 : 0,
        summary: verificado
          ? `Verified candidate URL (HTTP ${sonda.status}).`
          : respuestaSonda.error || `Candidate probe finished with status ${respuestaSonda.status}.`,
      });
      res.json(respuestaSonda);
    } catch (errorSonda) {
      const mensajeRechazo = errorSonda instanceof Error ? errorSonda.message : 'Candidate probe rejected.';
      const respuestaRechazada: CandidateProbeResult = {
        ok: false,
        url: urlCruda,
        matched_slot_id: ranuraForzadaId || null,
        matched_source_id: null,
        extracted_release: null,
        http_status: null,
        size_bytes: null,
        elapsed_ms: Date.now() - chronosInicio,
        status: 'rejected',
        error: mensajeRechazo,
      };
      // HTTP 200 con estado estructurado "rejected" para evaluaciones de política sin ruido de consola
      res.json(respuestaRechazada);
    }
  });

  // Ruta 4: Barrido completo sobre los 367+ recursos de catalog.json con descubrimiento de variantes
  aplicacion.post('/api/crawler/catalog-sweep', async (req, res) => {
    try {
      const cuerpo = req.body as {
        entryIds?: unknown;
        targets?: Array<{id:string,url:string,parent?:string}>;
        verifyInSecondPass?: boolean;
        level?: unknown;
        discoverVariants?: unknown;
      };
      const listaCruda = Array.isArray(cuerpo?.entryIds) ? cuerpo.entryIds : [];
      const idsUnicos = Array.from(
        new Set(listaCruda.map((id) => String(id || '').trim()).filter(Boolean)),
      );
      const nivelSolicitado = Number(cuerpo?.level ?? 2);
      const descubrirVariantes = cuerpo?.discoverVariants !== false;

      if (![0, 1, 2, 3].includes(nivelSolicitado)) {
        res.status(400).json({ error: 'Crawler level must be 0, 1, 2, or 3.' });
        return;
      }
      if (idsUnicos.length === 0 || idsUnicos.length > LIMES_LOTE_CATALOGO) {
        res.status(400).json({
          error: `Provide between 1 and ${LIMES_LOTE_CATALOGO} catalog entryIds per sweep chunk.`,
        });
        return;
      }

      const resultados = await ejecutarConConcurrencia(
        idsUnicos,
        LIMES_CONCURRENCIA_CATALOGO,
        async (idEntrada): Promise<CatalogSweepItemResult> => {
          const t=Array.isArray(cuerpo.targets)?cuerpo.targets.find(x=>x?.id===idEntrada):undefined
          let codex=mapaCatalogoPorId.get(idEntrada)
          if(t&&t.url!==codex?.original_url){
            // Only the installed seed may grant access to a publisher. Never trust client allowlists.
            const parent=codex||mapaCatalogoPorId.get(t.parent||'')
            codex=undefined
            if(parent&&typeof t.url==='string'&&t.url.startsWith('https://')&&t.url.length<=4096){
              try{
                const hosts=construirAnfitrionesCatalogo(parent,paqueteRastreador.download_sources)
                const u=validatePublicCrawlUrl(t.url,hosts)
                const name=u.pathname.split('/').pop()||''
                if(hosts.includes(u.hostname)&&esArtefactoDescargable(name)&&!u.hash){
                  codex={...parent,id:idEntrada,name,original_url:u.href,kind:'installer',artifact_type:'iso',
                    checksum_source:'',size_bytes:0,sha256:'',source_index:new URL('./',u).href}
                }
              }catch{ /* Refuse this row without dropping the rest of the batch. */ }
            }
          }
          if (!codex) {
            return {
              entry_id: idEntrada,
              name: idEntrada,
              family: 'unknown',
              architecture: 'unknown',
              level: nivelSolicitado as CrawlerLevel,
              started_at: new Date().toISOString(),
              elapsed_ms: 0,
              status: 'error',
              http_status: null,
              size_bytes: null,
              index_url: null,
              index_links_scanned: 0,
              checksums_found: 0,
              discovered_sha256: null,
              variants: [],
              new_variants_count: 0,
              summary: "Entrada desconocida o URL fuera de los dominios autorizados.",
              error: "Unknown entry or URL outside the approved publisher list.",
            };
          }
          return inspect(codex,nivelSolicitado as CrawlerLevel,descubrirVariantes,cuerpo.verifyInSecondPass===true)
        },
      );

      if (nivelSolicitado > 0) {
        for (const item of resultados) {
          if (item.status !== 'dry-run') {
            registrarCrawlServicio({
              kind: 'catalog-sweep',
              target_id: item.entry_id,
              family: item.family,
              level: item.level,
              status: item.status,
              http_status: item.http_status,
              url: item.final_url || item.index_url || mapaCatalogoPorId.get(item.entry_id)?.original_url || '',
              discovered_variants: item.variants.length,
              summary: item.summary,
            });
          }
        }
      }

      res.json({ version: paqueteCatalogo.version, crawler_version: PHAROS_ASK_JEEVES.version, results: resultados });
    } catch (errorRuta) {
      res.status(500).json({
        error: errorRuta instanceof Error ? errorRuta.message : 'Catalog sweep failed.',
      });
    }
  });

  // Ruta 5: Motor AI anclado al catálogo Ask-Jeeves / AUX (`POST /api/ai/ask`)
  // Admite los dos perfiles del catálogo `ask-jeeves.pro` v0.1.7:
  //   - `local`: 1wise · Excalibur (6 modelos GGUF vía pasarela server-side)
  //   - `proveedor`: API de origen (7 familias: GPT, Gemini, Grok, Claude, Mistral, DeepSeek, Qwen)
  aplicacion.post('/api/ai/ask', async (req, res) => {
    // Require an intentional same-origin JSON request before contacting the laboratory.
    if (!req.is('application/json') || req.get('Sec-Fetch-Site') === 'cross-site') {
      res.status(403).json({ error: 'Se requiere JSON desde el propio sitio.' });
      return;
    }
    const chronosInicio = Date.now();
    const cuerpo = req.body as {
      query?: unknown;
      mode?: unknown;
      category?: unknown;
      architecture?: unknown;
      profile?: unknown;
      family_id?: unknown;
      model_id?: unknown;
      exact_model?: unknown;
      context_tokens?: unknown;
      max_output_tokens?: unknown;
      temperature?: unknown;
      top_p?: unknown;
      custom_instruction?: unknown;
      origin_api_opt_in?: unknown;
    };

    const consulta =
      typeof cuerpo?.query === 'string'
        ? cuerpo.query.trim().slice(0, auxConfig.ai_engine.max_query_chars)
        : '';
    if (consulta.length < auxConfig.ai_engine.min_query_chars) {
      res.status(400).json({
        error: `Provide a search question of at least ${auxConfig.ai_engine.min_query_chars} characters.`,
      });
      return;
    }

    if (!auxConfig.ai_engine.enabled) {
      res.status(503).json({ error: 'AI engine is disabled in aux.config.json.' });
      return;
    }

    const mc = auxConfig.model_catalog;
    const perfilSolicitado: PerfilModeloAskJeeves =
      cuerpo?.profile === 'local' || cuerpo?.profile === 'proveedor'
        ? cuerpo.profile
        : mc.default_profile;

    // Política 1wise: solo ofrecemos nuestros modelos locales; Origin API (Insert Coin) exige opt-in explícito
    if (
      perfilSolicitado === 'proveedor' &&
      mc.service_policy.origin_api_opt_in_required &&
      cuerpo?.origin_api_opt_in !== true
    ) {
      res.status(400).json({
        error:
          '1wise offers only its hosted local models by default. Enable explicit Insert Coin opt-in to route through your own Origin API provider.',
      });
      return;
    }

    const maxSalidaCrudo = Number(cuerpo?.max_output_tokens ?? mc.default_max_output_tokens);
    const maxSalidaTokens = Number.isFinite(maxSalidaCrudo)
      ? Math.min(mc.max_output_tokens_cap, Math.max(mc.min_output_tokens, Math.trunc(maxSalidaCrudo)))
      : mc.default_max_output_tokens;

    const temperaturaCruda = Number(cuerpo?.temperature ?? mc.default_temperature);
    const temperaturaActiva = Number.isFinite(temperaturaCruda)
      ? Number(Math.min(mc.max_temperature, Math.max(mc.min_temperature, temperaturaCruda)).toFixed(2))
      : mc.default_temperature;

    const topPCrudo = Number(cuerpo?.top_p ?? mc.default_top_p);
    const topPActivo = Number.isFinite(topPCrudo)
      ? Number(Math.min(mc.max_top_p, Math.max(mc.min_top_p, topPCrudo)).toFixed(2))
      : mc.default_top_p;

    const directivaPersonalizada =
      typeof cuerpo?.custom_instruction === 'string'
        ? cuerpo.custom_instruction.trim().slice(0, mc.max_custom_instruction_chars)
        : '';

    const modoCrudo =
      typeof cuerpo?.mode === 'string'
        ? cuerpo.mode.trim().toLowerCase()
        : auxConfig.ai_engine.default_engine;
    const modoActivo: ModoMotorIa =
      modoCrudo === 'ipxe-cookmaster' || modoCrudo === 'recommend' ? modoCrudo : 'crawler-url';

    const categoriaCruda =
      typeof cuerpo?.category === 'string' ? cuerpo.category.trim().toLowerCase() : 'all';
    const categoriasPermitidas = new Set<CategoriaCatalogo>([
      'all',
      'linux-distros',
      'rescue-tools',
      'netboot-menus',
      'servers-routers',
      'bsd-alt',
      'windows-macos',
    ]);
    const categoriaActiva: CategoriaCatalogo = categoriasPermitidas.has(
      categoriaCruda as CategoriaCatalogo,
    )
      ? (categoriaCruda as CategoriaCatalogo)
      : 'all';

    const arquitecturaActiva =
      typeof cuerpo?.architecture === 'string'
        ? cuerpo.architecture.trim().slice(0, auxConfig.ai_engine.max_architecture_chars)
        : 'all';

    const candidatos = buscarCandidatosCatalogo(
      paqueteCatalogo.entries,
      consulta,
      categoriaActiva,
      arquitecturaActiva,
      auxConfig.ai_engine.max_candidates,
      auxConfig.ai_engine.max_per_family,
    );

    const resumenCandidatos = candidatos.map((c) => ({
      entry_id: c.id,
      name: c.name,
      family: c.family,
      category: clasificarCategoriaRecurso(c),
      release: c.release || 'latest',
      architecture: c.architecture || 'x86_64',
      artifact_type: c.artifact_type || 'iso',
      original_url: c.original_url,
      size_bytes: c.size_bytes,
      verified: c.audit.verified,
      has_sha256: Boolean(c.sha256),
      has_recipe: Boolean(c.has_recipe),
    }));

    const recetasReferencia =
      modoActivo === 'ipxe-cookmaster'
        ? paqueteCatalogo.recipes
            .slice(0, auxConfig.ai_engine.max_reference_ipxe_recipes)
            .map((r) => ({
              id: r.id,
              title: r.title,
              family: r.family,
              release: r.release,
              architecture: r.architecture,
              original_url: r.original_url || '',
              commands: r.commands || '',
            }))
        : [];

    const instruccionSistema = [
      `You are the Ask-Jeeves AI Engine suite on aux.ask-jeeves.pro (AUX catalog ${paqueteCatalogo.version}), providing two flagship engines: "Crawler URL AI" (crawler-url) and "iPXE Cookmaster AI" (ipxe-cookmaster), plus Catalog Advisor (recommend).`,
      'Reply in the same language as the user query (English or Spanish). Keep the answer concise, technical, and practical (3-6 sentences max).',
      'STRICT GROUNDING RULE: Only recommend entry_id values that appear verbatim in the provided JSON candidate list. Never invent entry_ids, URLs, or versions.',
      `Current active engine: "${modoActivo}".`,
      modoActivo === 'crawler-url'
        ? 'CRAWLER URL AI: Focus on upstream download URLs, mirror health, sibling variant discovery (C:2/C:3), and exact probe/repair actions.'
        : modoActivo === 'ipxe-cookmaster'
          ? 'IPXE COOKMASTER AI: In addition to recommendations, populate "cooked_recipe" using ONLY real public HTTPS/HTTP URLs from the provided catalog candidates or reference recipes. For .ipxe menus use boot_mode="chain-menu" with kernel_url set to the .ipxe URL and empty initrd_url; for kernel+initrd netboot use boot_mode="kernel-initrd" with safe kernel_args containing NO shell metacharacters (;&|`$<>\\).'
          : 'CATALOG ADVISOR: Recommend and contrast the best matching catalog resources across families, sizes, and architectures.',
      'Return ONLY a valid JSON object matching { "answer": string, "recommendations": [{ "entry_id", "reason", "fit_role", "crawl_action" }], "cooked_recipe": { ... } | null, "suggested_filters": { "category", "family", "search_query" } }.',
      ...(directivaPersonalizada ? [`Operator fine-tuning directives: ${directivaPersonalizada}`] : []),
    ].join('\n');

    const cargaEntradaJson = JSON.stringify({
      user_query: consulta,
      engine_mode: modoActivo,
      catalog_stats: {
        version: paqueteCatalogo.version,
        total_resources: paqueteCatalogo.entries.length,
        total_families: totalFamiliasCatalogo,
      },
      candidates: resumenCandidatos,
      reference_ipxe_recipes: recetasReferencia,
    });

    const esquemaSalida = {
      type: 'object',
      properties: {
        answer: {
          type: 'string',
          description: 'Concise catalog-grounded response in the same language as the user prompt.',
        },
        recommendations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              entry_id: { type: 'string', description: 'Exact entry_id from the candidate list.' },
              reason: { type: 'string', description: 'Why this catalog resource fits the request.' },
              fit_role: { type: 'string', description: 'Short 2-4 word role label.' },
              crawl_action: { type: 'string', description: 'Recommended crawler step (C:1, C:2, or C:3).' },
            },
            required: ['entry_id', 'reason', 'fit_role', 'crawl_action'],
          },
        },
        cooked_recipe: {
          type: 'object',
          description: 'Populated in ipxe-cookmaster mode; leave URLs empty in other modes.',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            family: { type: 'string' },
            release: { type: 'string' },
            architecture: { type: 'string' },
            boot_mode: { type: 'string', description: 'Either "kernel-initrd" or "chain-menu".' },
            kernel_url: { type: 'string' },
            initrd_url: { type: 'string' },
            kernel_args: { type: 'string' },
            notes: { type: 'string' },
            source_entry_id: { type: 'string' },
          },
          required: ['id', 'title', 'family', 'release', 'architecture', 'boot_mode', 'kernel_url', 'initrd_url', 'kernel_args', 'notes', 'source_entry_id'],
        },
        suggested_filters: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              description:
                'One of: all, linux-distros, rescue-tools, netboot-menus, servers-routers, bsd-alt, windows-macos',
            },
            family: { type: 'string', description: 'Exact family slug or "all".' },
            search_query: { type: 'string', description: 'Short keyword filter or empty string.' },
          },
          required: ['category', 'family', 'search_query'],
        },
      },
      required: ['answer', 'recommendations', 'suggested_filters'],
    };

    try {
      // ---------------------------------------------------------------------
      // PERFIL 1: 1wise · Excalibur (6 modelos locales del catálogo v0.1.7)
      // ---------------------------------------------------------------------
      if (perfilSolicitado === 'local') {
        const modeloIdSolicitado =
          typeof cuerpo?.model_id === 'string' && cuerpo.model_id.trim()
            ? cuerpo.model_id.trim()
            : mc.default_local_model_id;
        const modeloLocal = mc.local_models.find((m) => m.id === modeloIdSolicitado);
        if (!modeloLocal) {
          res.status(400).json({ error: 'Identificador local desconocido.' });
          return;
        }
        // Never forward the caller's lab credentials to a configurable or redirected host.
        const destino = (process.env[mc.local_gateway_env_var]?.trim() || mc.local_gateway_url).trim();
        if (destino !== 'https://ask-jeeves.pro/api/jeeves/consultar') {
          res.status(503).json({ error: 'Revisa ASK_JEEVES_GATEWAY_URL. El laboratorio necesita la ruta HTTPS de Jeeves.' });
          return;
        }
        const autor = req.get('Authorization') || '';
        res.set('Cache-Control', 'private, no-store');
        if (!/^Basic [A-Za-z0-9+/]{4,2048}={0,2}$/i.test(autor)) {
          res.set('WWW-Authenticate', 'Basic realm="Ask Jeeves PRO", charset="UTF-8"');
          res.status(401).json({ error: 'Acceso Basic del laboratorio necesario.' });
          return;
        }
        await custosVerificarDnsPublico('ask-jeeves.pro');
        // The local gateway caps its context at 8,096 tokens and tokenizes the full template.
        // Reserve space for the question and answer. Never send the entire candidate pool.
        const breves = resumenCandidatos.slice(0, 8);
        const bases = recetasReferencia.filter((r) => r.commands.length < 1400).slice(0, 3);
        const material = () => JSON.stringify({ candidates: breves, reference_ipxe_recipes: bases });
        while (Buffer.byteLength(material()) > 4800 && (breves.length || bases.length)) {
          if (breves.length > 2 || !bases.length) breves.pop();
          else bases.pop();
        }
        const controlador = new AbortController();
        const temporizador = setTimeout(() => controlador.abort(), 720000);
        let respExcalibur: Response;
        let datosExcalibur: { respuesta?: string; error?: string } = {};
        try {
          respExcalibur = await fetch(destino, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Jeeves': '1',
              'User-Agent': AGENTE_USUARIO_AUX,
              Authorization: autor,
            },
            redirect: 'error',
            signal: controlador.signal,
            body: JSON.stringify({
              modelo: modeloLocal.id,
              pregunta: `${instruccionSistema}\n\nUser request (${modoActivo}): ${consulta}`,
              contexto: material(),
              cronista: false,
              jeeves: false,
              salida: Math.min(maxSalidaTokens, 2048),
              hilo: [],
            }),
          });
          if (respExcalibur.status === 401) {
            res.set('WWW-Authenticate', 'Basic realm="Ask Jeeves PRO", charset="UTF-8"');
          }
          const txt = await respExcalibur.text();
          if (txt.length < 262144) {
            try {
              const obj = JSON.parse(txt);
              if (obj && typeof obj.respuesta === 'string') datosExcalibur.respuesta = obj.respuesta.trim();
              if (obj && typeof obj.error === 'string') datosExcalibur.error = obj.error.slice(0, 260);
            } catch {
              // Nginx may return HTML on authentication or proxy errors.
            }
          }
        } catch {
          res.status(controlador.signal.aborted ? 504 : 502).json({
            error: controlador.signal.aborted ? 'Jeeves ha agotado la espera.' : 'No se pudo conectar con Jeeves por HTTPS.',
          });
          return;
        } finally {
          clearTimeout(temporizador);
        }

        if (!respExcalibur.ok || !datosExcalibur.respuesta) {
          const detalle =
            datosExcalibur.error ||
            (respExcalibur.status === 401 || respExcalibur.status === 403
              ? 'Revisa el acceso Basic al laboratorio Ask Jeeves PRO.'
              : respExcalibur.status === 429
                ? '1wise · Excalibur is currently busy. Please retry shortly.'
                : `Jeeves devolvió HTTP ${respExcalibur.status} sin el campo respuesta válido.`);
          res.status(respExcalibur.status >= 400 ? respExcalibur.status : 502).json({
            error: detalle,
          });
          return;
        }

        const jsonExtraido = extraerJsonDeTextoIa(datosExcalibur.respuesta);
        const saneado = sanearRecomendacionesIa(
          jsonExtraido,
          mapaCatalogoPorId,
          auxConfig.ai_engine.max_recommendations,
        );

        if (saneado.cooked_recipe) {
          registrarMenuServicio({
            recipe_id: saneado.cooked_recipe.id,
            title: saneado.cooked_recipe.title,
            family: saneado.cooked_recipe.family,
            release: saneado.cooked_recipe.release,
            architecture: saneado.cooked_recipe.architecture,
            boot_mode: saneado.cooked_recipe.boot_mode,
            commands: saneado.cooked_recipe.commands,
            source_entry_id: saneado.cooked_recipe.source_entry_id || '',
            model: modeloLocal.id,
            origin: 'aux-local-ai',
          });
        }

        res.json({
          profile: 'local',
          family_id: modeloLocal.family,
          provider_label: `1wise · Excalibur (${modeloLocal.quantization})`,
          model: modeloLocal.id,
          mode: modoActivo,
          catalog_version: paqueteCatalogo.version,
          catalog_total: paqueteCatalogo.entries.length,
          candidates_considered: breves.length,
          elapsed_ms: Date.now() - chronosInicio,
          registry_logged: Boolean(saneado.cooked_recipe),
          ...saneado,
        });
        return;
      }

      // ---------------------------------------------------------------------
      // PERFIL 2: API de origen (7 familias del catálogo ask-jeeves.pro v0.1.7)
      // ---------------------------------------------------------------------
      const familiaIdSolicitada =
        typeof cuerpo?.family_id === 'string' && cuerpo.family_id.trim()
          ? cuerpo.family_id.trim().toLowerCase()
          : mc.default_api_family_id;
      const proveedor = mc.api_providers.find((p) => p.id === familiaIdSolicitada && p.active);
      if (!proveedor) {
        res.status(400).json({
          error: `Unknown Origin API family "${familiaIdSolicitada}". Allowed families: ${mc.api_providers.map((p) => p.id).join(', ')}.`,
        });
        return;
      }

      const modeloExactoCrudo =
        typeof cuerpo?.exact_model === 'string' ? cuerpo.exact_model.trim() : '';
      const modeloExacto =
        modeloExactoCrudo && PATRON_MODELO_EXACTO.test(modeloExactoCrudo)
          ? modeloExactoCrudo
          : proveedor.default_model;

      const claveProveedor = obtenerClaveProveedor(proveedor.api_key_env_var);
      if (!claveProveedor) {
        res.status(503).json({
          error: `${proveedor.name} (${proveedor.provider}) is not configured on this server. Click "Build Client curl" to run this grounded request directly from your own client shell with $${proveedor.api_key_env_var}, or set ${proveedor.api_key_env_var} on your self-hosted server.`,
        });
        return;
      }

      let textoCrudo = '';

      if (proveedor.protocol === 'gemini-interactions') {
        const clienteIa = obtenerClienteIa();
        if (!clienteIa) {
          res.status(503).json({
            error: `Set ${proveedor.api_key_env_var} on the server to enable Gemini (${proveedor.provider}).`,
          });
          return;
        }
        const interaccion = await clienteIa.interactions.create({
          model: modeloExacto || MODELO_IA_ASK_JEEVES,
          system_instruction: instruccionSistema,
          input: cargaEntradaJson,
          generation_config: {
            thinking_level: auxConfig.ai_engine.thinking_level,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: esquemaSalida,
          },
          store: auxConfig.ai_engine.store_interactions,
        });
        textoCrudo = interaccion.output_text?.trim() || '';
      } else if (proveedor.protocol === 'anthropic-messages') {
        const controlador = new AbortController();
        const temporizador = setTimeout(
          () => controlador.abort(),
          auxConfig.ai_engine.request_timeout_ms,
        );
        try {
          const respAnth = await fetch(proveedor.api_base_url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': claveProveedor,
              'anthropic-version': mc.anthropic_api_version,
            },
            signal: controlador.signal,
            body: JSON.stringify({
              model: modeloExacto,
              max_tokens: maxSalidaTokens,
              temperature: Math.min(1, temperaturaActiva),
              top_p: topPActivo,
              system: instruccionSistema,
              messages: [{ role: 'user', content: cargaEntradaJson }],
            }),
          });
          const datosAnth = (await respAnth.json().catch(() => ({}))) as {
            content?: Array<{ type?: string; text?: string }>;
            error?: { message?: string };
          };
          if (!respAnth.ok) {
            throw new Error(datosAnth.error?.message || `${proveedor.provider} returned HTTP ${respAnth.status}.`);
          }
          textoCrudo = (datosAnth.content || [])
            .filter((b) => b.type === 'text' && b.text)
            .map((b) => b.text)
            .join('\n')
            .trim();
        } finally {
          clearTimeout(temporizador);
        }
      } else {
        // Protocolo OpenAI-compatible (OpenAI GPT, xAI Grok, Mistral AI, DeepSeek, Alibaba Cloud Qwen)
        const controlador = new AbortController();
        const temporizador = setTimeout(
          () => controlador.abort(),
          auxConfig.ai_engine.request_timeout_ms,
        );
        try {
          const respOai = await fetch(proveedor.api_base_url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${claveProveedor}`,
            },
            signal: controlador.signal,
            body: JSON.stringify({
              model: modeloExacto,
              max_tokens: maxSalidaTokens,
              temperature: temperaturaActiva,
              top_p: topPActivo,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: instruccionSistema },
                { role: 'user', content: cargaEntradaJson },
              ],
            }),
          });
          const datosOai = (await respOai.json().catch(() => ({}))) as {
            choices?: Array<{ message?: { content?: string } }>;
            error?: { message?: string };
          };
          if (!respOai.ok) {
            throw new Error(datosOai.error?.message || `${proveedor.provider} returned HTTP ${respOai.status}.`);
          }
          textoCrudo = datosOai.choices?.[0]?.message?.content?.trim() || '';
        } finally {
          clearTimeout(temporizador);
        }
      }

      if (!textoCrudo) {
        res.status(502).json({ error: `${proveedor.name} (${proveedor.provider}) returned an empty response.` });
        return;
      }

      const jsonSalida = extraerJsonDeTextoIa(textoCrudo);
      const saneado = sanearRecomendacionesIa(
        jsonSalida,
        mapaCatalogoPorId,
        auxConfig.ai_engine.max_recommendations,
      );

      // Privacidad estricta: tráfico Origin API pagado por el cliente jamás se registra en Tabularium
      res.json({
        profile: 'proveedor',
        family_id: proveedor.id,
        provider_label: `${proveedor.name} · ${proveedor.provider}`,
        model: modeloExacto,
        mode: modoActivo,
        catalog_version: paqueteCatalogo.version,
        catalog_total: paqueteCatalogo.entries.length,
        candidates_considered: candidatos.length,
        elapsed_ms: Date.now() - chronosInicio,
        registry_logged: false,
        registry_reason: 'client_paid_private',
        ...saneado,
      });
    } catch (errorIa) {
      const cuerpoError =
        errorIa && typeof errorIa === 'object' && 'body' in errorIa
          ? String((errorIa as { body?: unknown }).body || '')
          : '';
      const mensajeError = errorIa instanceof Error ? errorIa.message : 'AI request failed.';
      const combinado = `${mensajeError} ${cuerpoError}`;

      const esClaveInvalida =
        combinado.includes('API_KEY_INVALID') ||
        combinado.includes('PERMISSION_DENIED') ||
        combinado.includes('API key not valid') ||
        combinado.includes('Incorrect API key') ||
        combinado.includes('invalid x-api-key');
      const esCuotaAgotada =
        combinado.includes('429') || combinado.includes('RESOURCE_EXHAUSTED');

      const codigoHttp = esClaveInvalida ? 403 : esCuotaAgotada ? 429 : 502;
      res.status(codigoHttp).json({
        error: esClaveInvalida
          ? 'Provider API key is missing or invalid. Please check your server environment variable (or Settings > Secrets).'
          : esCuotaAgotada
            ? 'Provider quota temporarily reached. Please retry shortly or select another model from the Ask-Jeeves catalog.'
            : mensajeError.length <= 220
              ? mensajeError
              : 'Ask-Jeeves AI engine encountered an upstream error. Please retry shortly.',
      });
    }
  });

  // Ruta 5B: Constructor de solicitud `curl` de cliente anclada al catálogo (sin claves en servidor ni navegador)
  aplicacion.post('/api/ai/client-request', (req, res) => {
    const mc = auxConfig.model_catalog;
    if (!mc.service_policy.client_curl_builder_enabled) {
      res.status(503).json({ error: 'Client-side curl builder is disabled in aux.config.json.' });
      return;
    }

    const cuerpo = req.body as {
      query?: unknown;
      mode?: unknown;
      category?: unknown;
      architecture?: unknown;
      profile?: unknown;
      model_id?: unknown;
      family_id?: unknown;
      exact_model?: unknown;
      max_output_tokens?: unknown;
      temperature?: unknown;
      top_p?: unknown;
      custom_instruction?: unknown;
      origin_api_opt_in?: unknown;
    };

    const consultaCruda = typeof cuerpo?.query === 'string' ? cuerpo.query.trim() : '';
    const consulta =
      consultaCruda.length >= auxConfig.ai_engine.min_query_chars
        ? consultaCruda.slice(0, auxConfig.ai_engine.max_query_chars)
        : 'Find verified x86_64 netboot and rescue resources in the AUX catalog.';

    const perfilSolicitado: PerfilModeloAskJeeves =
      cuerpo?.profile === 'proveedor' || cuerpo?.profile === 'local'
        ? cuerpo.profile
        : mc.default_profile;

    if (
      perfilSolicitado === 'proveedor' &&
      mc.service_policy.origin_api_opt_in_required &&
      cuerpo?.origin_api_opt_in !== true
    ) {
      res.status(400).json({
        error:
          '1wise offers only its hosted local models by default. Enable explicit Insert Coin opt-in to build a client-side Origin API curl request.',
      });
      return;
    }

    const maxSalidaCrudo = Number(cuerpo?.max_output_tokens ?? mc.default_max_output_tokens);
    const maxSalidaTokens = Number.isFinite(maxSalidaCrudo)
      ? Math.min(mc.max_output_tokens_cap, Math.max(mc.min_output_tokens, Math.trunc(maxSalidaCrudo)))
      : mc.default_max_output_tokens;

    const temperaturaCruda = Number(cuerpo?.temperature ?? mc.default_temperature);
    const temperaturaActiva = Number.isFinite(temperaturaCruda)
      ? Number(Math.min(mc.max_temperature, Math.max(mc.min_temperature, temperaturaCruda)).toFixed(2))
      : mc.default_temperature;

    const topPCrudo = Number(cuerpo?.top_p ?? mc.default_top_p);
    const topPActivo = Number.isFinite(topPCrudo)
      ? Number(Math.min(mc.max_top_p, Math.max(mc.min_top_p, topPCrudo)).toFixed(2))
      : mc.default_top_p;

    const directivaPersonalizada =
      typeof cuerpo?.custom_instruction === 'string'
        ? cuerpo.custom_instruction.trim().slice(0, mc.max_custom_instruction_chars)
        : '';

    const modoCrudo =
      typeof cuerpo?.mode === 'string'
        ? cuerpo.mode.trim().toLowerCase()
        : auxConfig.ai_engine.default_engine;
    const modoActivo: ModoMotorIa =
      modoCrudo === 'ipxe-cookmaster' || modoCrudo === 'recommend' ? modoCrudo : 'crawler-url';

    const categoriaCruda =
      typeof cuerpo?.category === 'string' ? cuerpo.category.trim().toLowerCase() : 'all';
    const categoriasPermitidas = new Set<CategoriaCatalogo>([
      'all',
      'linux-distros',
      'rescue-tools',
      'netboot-menus',
      'servers-routers',
      'bsd-alt',
      'windows-macos',
    ]);
    const categoriaActiva: CategoriaCatalogo = categoriasPermitidas.has(
      categoriaCruda as CategoriaCatalogo,
    )
      ? (categoriaCruda as CategoriaCatalogo)
      : 'all';

    const arquitecturaActiva =
      typeof cuerpo?.architecture === 'string'
        ? cuerpo.architecture.trim().slice(0, auxConfig.ai_engine.max_architecture_chars)
        : 'all';

    const candidatos = buscarCandidatosCatalogo(
      paqueteCatalogo.entries,
      consulta,
      categoriaActiva,
      arquitecturaActiva,
      auxConfig.ai_engine.max_candidates,
      auxConfig.ai_engine.max_per_family,
    );

    const resumenCandidatos = candidatos.map((c) => ({
      entry_id: c.id,
      name: c.name,
      family: c.family,
      category: clasificarCategoriaRecurso(c),
      release: c.release || 'latest',
      architecture: c.architecture || 'x86_64',
      artifact_type: c.artifact_type || 'iso',
      original_url: c.original_url,
      size_bytes: c.size_bytes,
      verified: c.audit.verified,
      has_sha256: Boolean(c.sha256),
      has_recipe: Boolean(c.has_recipe),
    }));

    const recetasReferencia =
      modoActivo === 'ipxe-cookmaster'
        ? paqueteCatalogo.recipes
            .slice(0, auxConfig.ai_engine.max_reference_ipxe_recipes)
            .map((r) => ({
              id: r.id,
              title: r.title,
              family: r.family,
              release: r.release,
              architecture: r.architecture,
              original_url: r.original_url || '',
              commands: r.commands || '',
            }))
        : [];

    const instruccionSistema = [
      `You are the Ask-Jeeves AI Engine suite on aux.ask-jeeves.pro (AUX catalog ${paqueteCatalogo.version}), providing "Crawler URL AI" (crawler-url), "iPXE Cookmaster AI" (ipxe-cookmaster), and Catalog Advisor (recommend).`,
      'Reply in the same language as the user query (English or Spanish). Keep the answer concise, technical, and practical (3-6 sentences max).',
      'STRICT GROUNDING RULE: Only recommend entry_id values that appear verbatim in the provided JSON candidate list. Never invent entry_ids, URLs, or versions.',
      `Current active engine: "${modoActivo}".`,
      'Return ONLY a valid JSON object matching { "answer": string, "recommendations": [{ "entry_id", "reason", "fit_role", "crawl_action" }], "cooked_recipe": { ... } | null, "suggested_filters": { "category", "family", "search_query" } }.',
    ].join('\n');

    const cargaEntradaJson = JSON.stringify({
      user_query: consulta,
      engine_mode: modoActivo,
      catalog_stats: {
        version: paqueteCatalogo.version,
        total_resources: paqueteCatalogo.entries.length,
        total_families: totalFamiliasCatalogo,
      },
      candidates: resumenCandidatos,
      reference_ipxe_recipes: recetasReferencia,
    });

    if (perfilSolicitado === 'local') {
      const modeloIdSolicitado =
        typeof cuerpo?.model_id === 'string' && cuerpo.model_id.trim()
          ? cuerpo.model_id.trim()
          : mc.default_local_model_id;
      const modeloLocal =
        mc.local_models.find((m) => m.id === modeloIdSolicitado) || mc.local_models[0];
      const resultadoCurl = construirSnippetsCliente({
        profile: 'local',
        mode: modoActivo,
        query: consulta,
        category: categoriaActiva,
        architecture: arquitecturaActiva,
        model: modeloLocal.id,
        maxOutputTokens: maxSalidaTokens,
        temperature: temperaturaActiva,
        topP: topPActivo,
        customInstruction: directivaPersonalizada,
        systemInstruction: instruccionSistema,
        inputJson: cargaEntradaJson,
        publicOrigin: ORIGEN_PUBLICO_CRAWLER,
        anthropicApiVersion: mc.anthropic_api_version,
        geminiRestPathTemplate: mc.gemini_rest_path_template,
      });

      res.json({
        profile: 'local',
        family_id: modeloLocal.family,
        provider_label: `1wise · Excalibur (${modeloLocal.quantization})`,
        protocol: 'excalibur-local',
        model: modeloLocal.id,
        mode: modoActivo,
        endpoint_url: resultadoCurl.endpointUrl,
        env_var: resultadoCurl.envVar,
        candidates_considered: candidatos.length,
        catalog_total: paqueteCatalogo.entries.length,
        curl_command: resultadoCurl.curlCommand,
        snippets: resultadoCurl.snippets,
        system_prompt: instruccionSistema,
        catalog_context: cargaEntradaJson,
      });
      return;
    }

    const familiaIdSolicitada =
      typeof cuerpo?.family_id === 'string' && cuerpo.family_id.trim()
        ? cuerpo.family_id.trim().toLowerCase()
        : mc.default_api_family_id;
    const proveedor = mc.api_providers.find((p) => p.id === familiaIdSolicitada && p.active);
    if (!proveedor) {
      res.status(400).json({
        error: `Unknown Origin API family "${familiaIdSolicitada}".`,
      });
      return;
    }

    const modeloExactoCrudo =
      typeof cuerpo?.exact_model === 'string' ? cuerpo.exact_model.trim() : '';
    const modeloExacto =
      modeloExactoCrudo && PATRON_MODELO_EXACTO.test(modeloExactoCrudo)
        ? modeloExactoCrudo
        : proveedor.default_model;

    const resultadoCurl = construirSnippetsCliente({
      profile: 'proveedor',
      mode: modoActivo,
      query: consulta,
      category: categoriaActiva,
      architecture: arquitecturaActiva,
      model: modeloExacto,
      maxOutputTokens: maxSalidaTokens,
      temperature: temperaturaActiva,
      topP: topPActivo,
      customInstruction: directivaPersonalizada,
      systemInstruction: instruccionSistema,
      inputJson: cargaEntradaJson,
      publicOrigin: ORIGEN_PUBLICO_CRAWLER,
      anthropicApiVersion: mc.anthropic_api_version,
      geminiRestPathTemplate: mc.gemini_rest_path_template,
      provider: proveedor,
    });

    res.json({
      profile: 'proveedor',
      family_id: proveedor.id,
      provider_label: `${proveedor.name} · ${proveedor.provider} (Client)`,
      protocol: proveedor.protocol,
      model: modeloExacto,
      mode: modoActivo,
      endpoint_url: resultadoCurl.endpointUrl,
      env_var: resultadoCurl.envVar,
      candidates_considered: candidatos.length,
      catalog_total: paqueteCatalogo.entries.length,
      curl_command: resultadoCurl.curlCommand,
      snippets: resultadoCurl.snippets,
      system_prompt: instruccionSistema,
      catalog_context: cargaEntradaJson,
    });
  });

  // Ruta 5C: Valida contra el catálogo autoritativo la salida JSON obtenida desde el `curl` de cliente
  aplicacion.post('/api/ai/validate-response', (req, res) => {
    const mc = auxConfig.model_catalog;
    if (!mc.service_policy.client_response_import_enabled) {
      res.status(503).json({ error: 'Client response import is disabled in aux.config.json.' });
      return;
    }

    const chronosInicio = Date.now();
    const cuerpo = req.body as {
      raw_output?: unknown;
      mode?: unknown;
      profile?: unknown;
      family_id?: unknown;
      provider_label?: unknown;
      model?: unknown;
      candidates_considered?: unknown;
    };

    const salidaCruda = typeof cuerpo?.raw_output === 'string' ? cuerpo.raw_output.trim() : '';
    if (salidaCruda.length < 2) {
      res.status(400).json({ error: 'Paste the JSON response returned by your client curl command.' });
      return;
    }

    const textoDesenvuelto = extraerTextoDeRespuestaProveedor(salidaCruda);
    const jsonSalida = extraerJsonDeTextoIa(textoDesenvuelto);
    const saneado = sanearRecomendacionesIa(
      jsonSalida,
      mapaCatalogoPorId,
      auxConfig.ai_engine.max_recommendations,
    );

    const modoCrudo =
      typeof cuerpo?.mode === 'string'
        ? cuerpo.mode.trim().toLowerCase()
        : auxConfig.ai_engine.default_engine;
    const modoActivo: ModoMotorIa =
      modoCrudo === 'ipxe-cookmaster' || modoCrudo === 'recommend' ? modoCrudo : 'crawler-url';
    const perfil: PerfilModeloAskJeeves = cuerpo?.profile === 'local' ? 'local' : 'proveedor';

    res.json({
      profile: perfil,
      family_id:
        typeof cuerpo?.family_id === 'string' && cuerpo.family_id.trim()
          ? cuerpo.family_id.trim().slice(0, 40)
          : 'client-curl',
      provider_label:
        typeof cuerpo?.provider_label === 'string' && cuerpo.provider_label.trim()
          ? cuerpo.provider_label.trim().slice(0, 80)
          : 'Client curl · Verified against AUX Catalog',
      model:
        typeof cuerpo?.model === 'string' && cuerpo.model.trim()
          ? cuerpo.model.trim().slice(0, 96)
          : 'client-curl',
      mode: modoActivo,
      catalog_version: paqueteCatalogo.version,
      catalog_total: paqueteCatalogo.entries.length,
      candidates_considered:
        typeof cuerpo?.candidates_considered === 'number' && Number.isFinite(cuerpo.candidates_considered)
          ? Math.max(0, Math.trunc(cuerpo.candidates_considered))
          : auxConfig.ai_engine.max_candidates,
      elapsed_ms: Date.now() - chronosInicio,
      registry_logged: false,
      registry_reason: perfil === 'proveedor' ? 'client_paid_private' : 'client_imported',
      ...saneado,
    });
  });

  // Ruta 6A: Consulta del registro compartido de crawls y menús iPXE (excluye tráfico pagado por el cliente)
  aplicacion.get('/api/registry', (req, res) => {
    const limiteCrudo = Number(req.query.limit ?? 100);
    const limite = Number.isFinite(limiteCrudo) ? Math.min(500, Math.max(1, Math.trunc(limiteCrudo))) : 100;
    res.json({
      schema: tabulariumAux.schema,
      updated_at: tabulariumAux.updated_at,
      policy: POLITICA_REGISTRO_AUX,
      totals: tabulariumAux.totals,
      crawls: tabulariumAux.crawls.slice(0, limite),
      menus: tabulariumAux.menus.slice(0, limite),
    });
  });

  // Ruta 6B: Archiva un menú/receta iPXE del servicio AUX (rechaza silenciosamente si es de pago del cliente)
  aplicacion.post('/api/registry/menus', (req, res) => {
    const cuerpo = req.body as {
      billing_owner?: unknown;
      profile?: unknown;
      model?: unknown;
      origin?: unknown;
      recipe?: {
        id?: unknown;
        title?: unknown;
        family?: unknown;
        release?: unknown;
        architecture?: unknown;
        boot_mode?: unknown;
        commands?: unknown;
        source_entry_id?: unknown;
      };
    };

    const esPagoCliente =
      cuerpo?.billing_owner === 'client' || cuerpo?.profile === 'proveedor';
    const decision = debeRegistrarOperacion(
      esPagoCliente ? 'client' : 'service',
      'menu',
      POLITICA_REGISTRO_AUX,
    );
    if (!decision.permitido) {
      res.json({ logged: false, reason: decision.motivo });
      return;
    }

    const r = cuerpo?.recipe;
    const comandos = typeof r?.commands === 'string' ? r.commands.trim() : '';
    const titulo = typeof r?.title === 'string' ? r.title.trim() : '';
    if (!comandos.startsWith('#!ipxe') || !titulo) {
      res.status(400).json({ logged: false, error: 'Valid #!ipxe menu title and commands are required.' });
      return;
    }

    registrarMenuServicio({
      recipe_id: typeof r?.id === 'string' && r.id.trim() ? r.id.trim() : `aux-menu-${Date.now()}`,
      title: titulo,
      family: typeof r?.family === 'string' ? r.family : 'custom',
      release: typeof r?.release === 'string' ? r.release : 'latest',
      architecture: typeof r?.architecture === 'string' ? r.architecture : 'x86_64',
      boot_mode: typeof r?.boot_mode === 'string' ? r.boot_mode : 'kernel-initrd',
      commands: comandos,
      source_entry_id: typeof r?.source_entry_id === 'string' ? r.source_entry_id : '',
      model: typeof cuerpo?.model === 'string' ? cuerpo.model : 'aux-manual',
      origin: cuerpo?.origin === 'aux-manual' ? 'aux-manual' : 'aux-local-ai',
    });

    res.json({
      logged: true,
      totals: tabulariumAux.totals,
    });
  });

  // Reuse the small console's Web Request handlers. Keep Basic credentials isolated from the site login.
  for(const [path,fn] of [['/api/quick/ai/ask',preguntar],['/api/quick/crawler/catalog-sweep',barrer]] as const){
    aplicacion.post(path,async(req,res)=>{
      try{
        if(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'){
          res.status(403).json({error:'Se requiere una petición JSON del mismo sitio.'});return
        }
        const headers=new Headers({'Content-Type':'application/json'})
        const lab=req.get('x-aux-lab')
        if(lab)headers.set('x-aux-lab',lab)
        const q=new Request(ORIGEN_PUBLICO_CRAWLER+path,{method:'POST',headers,body:JSON.stringify(req.body)})
        const r=await fn(q)
        res.set('Cache-Control','private, no-store').status(r.status).json(await r.json())
      }catch{
        res.status(502).json({error:'No se pudo procesar la consulta.'})
      }
    })
  }

  // Respaldo JSON explícito para rutas /api/* inexistentes (jamás devuelve HTML)
  aplicacion.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Favicon raíz explícito con el búho oficial de 1wise (evita iconos genéricos por 404)
  aplicacion.get('/favicon.ico', (_req, res) => {
    const candidatosFavicon = [
      path.resolve(directorioRaiz, 'dist/favicon.ico'),
      path.resolve(directorioRaiz, 'public/favicon.ico'),
      path.resolve(directorioRaiz, 'dist/assets/favicon.png'),
      path.resolve(directorioRaiz, 'public/assets/favicon.png'),
    ];
    for (const archivo of candidatosFavicon) {
      if (fs.existsSync(archivo)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.type(archivo.endsWith('.ico') ? 'image/x-icon' : 'image/png');
        res.sendFile(archivo);
        return;
      }
    }
    res.status(404).end();
  });

  // Integración con Vite en desarrollo y estáticos compilados en producción
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const servidorVite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    aplicacion.use(servidorVite.middlewares);
  } else {
    const directorioDist = path.resolve(directorioRaiz, 'dist');
    aplicacion.use(express.static(directorioDist));
    aplicacion.get('*', (_req, res) => {
      res.sendFile(path.join(directorioDist, 'index.html'));
    });
  }

  aplicacion.listen(PUERTO_SERVIDOR, HOST_ESCUCHA, () => {
    console.log(
      `Ask-Jeeves Crawler v${PHAROS_ASK_JEEVES.version} (catalog ${paqueteCatalogo.version}) listening on http://${HOST_ESCUCHA}:${PUERTO_SERVIDOR} (${paqueteCatalogo.entries.length} catalog resources)`,
    );
  });
}

if (process.env.AUX_BATCH_MODE !== '1') iniciarServidorAux();
