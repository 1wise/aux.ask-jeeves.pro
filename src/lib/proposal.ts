/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Motor Puro de Fusión de Propuestas Semanales (Avatar / v8)
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18
 * Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Valida, normaliza, deduplica y fusiona de forma no destructiva propuestas
 *   semanales `aux-catalog-v8` generadas por Avatar (Aplicaciones Prácticas)
 *   sobre el catálogo vivo de AUX:
 *     1. Seguridad de entrada (`custos`): verifica esquema `aux-catalog-v8`,
 *        límite de entradas, ausencia de claves peligrosas (`__proto__`),
 *        esquema público `http:`/`https:`, puertos estándar (80/443), ausencia
 *        de credenciales embebidas y exclusión de IPs literales o anfitriones
 *        locales/internos (`localhost`, `.local`, `.internal`, `.localhost`).
 *     2. Conservación estricta (`phulax`): jamás descarta recursos existentes
 *        que no aparezcan en una propuesta filtrada; preserva siempre los
 *        cuartetos manuales P (prioridad) y CDE (política) del operador.
 *     3. Deduplicación canónica (`katharsis`): detecta URLs duplicadas dentro
 *        de la propia propuesta (priorizando IDs existentes del catálogo o el
 *        ID coherente con la versión más reciente) para mantener un catálogo
 *        limpio y sin redundancias.
 *     4. Extracción completa de huellas y verificación: lee `sha256` tanto de
 *        la raíz como de `provenance.reported.sha256` y propaga `http_verified`
 *        hacia el bit observado `A:4` (Origin) y el registro de auditoría.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - propositum        (lat. propuesta)     : documento semanal `aux-catalog-v8`
 *   - codex / codices   (lat. registro/s)    : entradas normalizadas del catálogo
 *   - custos            (lat. guardián)      : validación estricta de URL y campos
 *   - katharsis         (gr. κάθαρσις)       : depuración y deduplicación por URL
 *   - kryptos           (gr. κρυπτός)        : huella criptográfica SHA-256
 *   - synkrisis         (gr. σύγκρισις)      : cálculo estructurado de diferencias
 * ============================================================================
 */

import type {
  AuxRecipe,
  CatalogEntry,
  RecipeComponent,
  WeeklyProposalAddedItem,
  WeeklyProposalMergeResult,
  WeeklyProposalSkippedItem,
  WeeklyProposalSummary,
  WeeklyProposalUpdateItem,
} from '../types/aux';
import { compareVersionStrings } from './crawler.ts';
import auxConfigJson from '../../aux.config.json' with { type: 'json' };

/** Límite máximo de entradas aceptadas en una propuesta semanal / JSON rastreado (aux.config.json). */
export const LIMES_ENTRADAS_PROPUESTA = auxConfigJson.crawler.max_proposal_entries ?? 25_000;

/** Límite máximo de tamaño de archivo en navegador al subir un JSON rastreado (32 MiB en aux.config.json). */
export const LIMES_BYTES_PROPUESTA = auxConfigJson.crawler.max_proposal_file_bytes ?? 32 * 1024 * 1024;

/** Puertos HTTP/HTTPS públicos autorizados por AUX. */
const NOMOS_PUERTOS_PROPUESTA = new Set(['', '80', '443']);

/** Patrones estrictos de integridad y PASCDE. */
const LOGOS_SHA256 = /^[a-fA-F0-9]{64}$/;
const LOGOS_POLITICA_HEX = /^[0-9A-Fa-f]{3}$/;
const LOGOS_PRIORIDAD_HEX = /^[0-9A-Fa-f]$/;
const CLAVES_PROHIBIDAS = new Set(['__proto__', 'prototype', 'constructor']);

/** Estructura flexible de una entrada cruda dentro de `aux-catalog-v8`. */
interface CodexCrudoPropuesta {
  parent_entry_id?: unknown;
  ia_proposal_owner?: unknown;
  ia_proposal_bit?: unknown;
  preset?: unknown;
  audit?: Partial<CatalogEntry['audit']>;
  id?: unknown;
  name?: unknown;
  family?: unknown;
  release?: unknown;
  architecture?: unknown;
  kind?: unknown;
  download_class?: unknown;
  artifact_type?: unknown;
  original_url?: unknown;
  source_index?: unknown;
  sha256?: unknown;
  checksum_source?: unknown;
  size_bytes?: unknown;
  priority?: unknown;
  policy?: unknown;
  identity?: unknown;
  resolved?: unknown;
  filename?: unknown;
  recipe?: Record<string, unknown>;
  components?: Array<Record<string, unknown>>;
  verification?: Record<string, unknown>;
  provenance?: {
    sweep_date?: unknown;
    parent_entry?: unknown;
    source?: unknown;
    reported?: {
      http_verified?: unknown;
      sha256?: unknown;
      verification?: Record<string, unknown>;
    };
  };
}

/** Estructura cruda del documento de propuesta semanal de Avatar. */
interface DocumentoPropuestaCrudo {
  schema?: unknown;
  updated_at?: unknown;
  metadata?: {
    version?: unknown;
    Timestamp?: unknown;
    timestamp?: unknown;
    'Author & Credits'?: unknown;
    author?: unknown;
    note?: unknown;
  };
  entries?: unknown;
}

/**
 * Sanea cadenas de texto de propuestas externas eliminando caracteres de control
 * y limitando su longitud para visualización segura en React.
 */
function sanearTexto(valor: unknown, respaldo = '', longitudMaxima = 320): string {
  if (typeof valor !== 'string') return respaldo;
  // eslint-disable-next-line no-control-regex
  const limpio = valor.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!limpio) return respaldo;
  return limpio.slice(0, longitudMaxima);
}

/**
 * Valida que una URL de propuesta sea pública (`http:` o `https:`), sin
 * credenciales embebidas, en puerto estándar y ajena a redes locales/privadas.
 */
export function validarUrlPublicaPropuesta(urlCruda: unknown): { ok: true; url: string } | { ok: false; razon: string } {
  if (typeof urlCruda !== 'string' || !urlCruda.trim()) {
    return { ok: false, razon: 'Missing original_url.' };
  }
  const texto = urlCruda.trim();
  if (texto.length > 2048) {
    return { ok: false, razon: 'URL exceeds 2048-character safety limit.' };
  }

  let analizada: URL;
  try {
    analizada = new URL(texto);
  } catch {
    return { ok: false, razon: 'Malformed URL syntax.' };
  }

  if (analizada.protocol !== 'https:' && analizada.protocol !== 'http:') {
    return { ok: false, razon: `Unsupported URL scheme "${analizada.protocol}".` };
  }
  if (analizada.username || analizada.password) {
    return { ok: false, razon: 'Embedded credentials in URL are rejected.' };
  }
  if (!NOMOS_PUERTOS_PROPUESTA.has(analizada.port)) {
    return { ok: false, razon: `Non-standard port "${analizada.port}" is rejected.` };
  }

  const host = analizada.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    /^[0-9.]+$/.test(host) ||
    host.includes(':')
  ) {
    return { ok: false, razon: `Local, internal, or literal-IP host "${host}" is excluded.` };
  }

  return { ok: true, url: texto };
}

/** Valida una URL auxiliar opcional (como `source_index` o `checksum_source`). */
function validarUrlOpcional(urlCruda: unknown): string {
  if (typeof urlCruda !== 'string' || !urlCruda.trim()) return '';
  const resultado = validarUrlPublicaPropuesta(urlCruda);
  return resultado.ok ? resultado.url : '';
}

/** Extrae la huella SHA-256 válida (64 hex) desde la raíz o `provenance.reported.sha256`. */
function extraerKryptosSha256(entrada: CodexCrudoPropuesta): string {
  const directa = typeof entrada.sha256 === 'string' ? entrada.sha256.trim() : '';
  if (LOGOS_SHA256.test(directa)) return directa.toLowerCase();
  const reportada =
    typeof entrada.provenance?.reported?.sha256 === 'string'
      ? entrada.provenance.reported.sha256.trim()
      : '';
  if (LOGOS_SHA256.test(reportada)) return reportada.toLowerCase();
  return '';
}

/** Determina si la propuesta acredita verificación HTTP en origen para esta entrada. */
function detectarVerificacionHttp(entrada: CodexCrudoPropuesta, sha256: string, tamanoBytes: number): boolean {
  if (entrada.provenance?.reported?.http_verified === true) return true;
  if (entrada.provenance?.reported?.verification?.http_verified === true) return true;
  if (entrada.verification?.http_verified === true) return true;
  if (entrada.verification?.download_hash === 'matched' || entrada.verification?.download_hash === 'verified') {
    return true;
  }
  if (entrada.resolved === true && Boolean(sha256) && tamanoBytes > 0) return true;
  return false;
}

/** Normaliza la clave canónica de URL para detectar duplicados exactos (insensible a mayúsculas en host). */
function claveCanonicaUrl(urlTexto: string): string {
  try {
    const u = new URL(urlTexto);
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.pathname}${u.search}`;
  } catch {
    return urlTexto.trim().toLowerCase();
  }
}

/**
 * Puntúa dos entradas de la propia propuesta que comparten exactamente la misma
 * `original_url`, prefiriendo:
 *   1. Una entrada cuyo `id` ya existe en el catálogo actual (estabilidad de ID).
 *   2. Una entrada cuyo `id` coincide con la versión actual `release` (evita IDs heredados obsoletos).
 *   3. Una entrada con SHA-256 o tamaño positivo.
 */
function puntuarCandidataDuplicada(
  entrada: CodexCrudoPropuesta,
  idsExistentes: Set<string>,
): number {
  const id = sanearTexto(entrada.id, '', 160);
  const release = sanearTexto(entrada.release, '', 80);
  let puntos = 0;

  if (idsExistentes.has(id)) puntos += 1000;

  // Coincidencia entre el slug de versión del ID y el campo `release` (ej. `3-25-0` vs `3.25.0`)
  const slugRelease = release.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slugRelease && slugRelease.length >= 3 && id.toLowerCase().includes(slugRelease)) {
    puntos += 100;
  }

  if (extraerKryptosSha256(entrada)) puntos += 20;
  if (typeof entrada.size_bytes === 'number' && entrada.size_bytes > 0) puntos += 10;
  if (!entrada.provenance?.parent_entry) puntos += 5;

  return puntos;
}

/**
 * Convierte una entrada verificada de una propuesta semanal en un `CatalogEntry`
 * completo compatible con SCHEMA-8 / PASCDE de 24 bits.
 */
function construirEntradaNueva(
  cruda: CodexCrudoPropuesta,
  idSeguro: string,
  urlValidada: string,
  marcaTemporalIso: string,
): CatalogEntry {
  const sha256 = extraerKryptosSha256(cruda);
  const tamanoBytes =
    typeof cruda.size_bytes === 'number' && Number.isFinite(cruda.size_bytes) && cruda.size_bytes >= 0
      ? Math.round(cruda.size_bytes)
      : 0;
  const httpVerificado = detectarVerificacionHttp(cruda, sha256, tamanoBytes);

  const politicaCruda = sanearTexto(cruda.policy, 'E04', 8).toUpperCase();
  const politica = LOGOS_POLITICA_HEX.test(politicaCruda) ? politicaCruda : 'E04';

  const prioridadCruda = sanearTexto(cruda.priority, '0', 4).toUpperCase();
  const prioridad = LOGOS_PRIORIDAD_HEX.test(prioridadCruda) ? prioridadCruda : '0';

  const familia = sanearTexto(cruda.family, 'other', 64).toLowerCase();
  const nombre = sanearTexto(cruda.name || cruda.filename, idSeguro, 200);
  const version = sanearTexto(cruda.release, 'latest', 80);
  const arquitectura = sanearTexto(cruda.architecture, 'x86_64', 48);
  const claseDescarga = sanearTexto(cruda.download_class, tamanoBytes > 1_200_000_000 ? 'heavy' : 'light', 32);
  const tipoArtefacto = sanearTexto(cruda.artifact_type, 'iso', 32);
  const kind = sanearTexto(cruda.kind, 'install', 48);
  const indiceFuente = validarUrlOpcional(cruda.source_index);
  const fuenteSumas = validarUrlOpcional(cruda.checksum_source) || (sha256 ? indiceFuente : '');
  const identidad = sanearTexto(cruda.identity, `proposal-${idSeguro}`, 128);
  const tieneReceta = Boolean(cruda.recipe && typeof cruda.recipe === 'object');

  return {
    id: idSeguro,
    name: nombre,
    family: familia,
    release: version,
    architecture: arquitectura,
    kind,
    download_class: claseDescarga,
    artifact_type: tipoArtefacto,
    original_url: urlValidada,
    source_index: indiceFuente,
    sha256,
    checksum_source: fuenteSumas,
    size_bytes: tamanoBytes,
    priority: prioridad,
    policy: politica,
    availability: httpVerificado ? 4 : 0,
    state: 0,
    known_mask: httpVerificado ? 1 << 18 : 0,
    identity: identidad,
    has_recipe: tieneReceta,
    audit: {
      status: httpVerificado ? 'reachable' : 'not-checked',
      verified: httpVerificado,
      http_status: httpVerificado ? 200 : null,
      checked_at: marcaTemporalIso,
      integrity: sha256 ? 'sha256-declared' : httpVerificado ? 'http-verified-proposal' : 'unverified',
      boot_test: 'not-tested',
    },
  };
}

/**
 * Actualiza de forma no destructiva una receta netboot (`AuxRecipe`) si la
 * propuesta trae nuevos componentes/release verificados para la misma entrada
 * (por ejemplo `aux-debian-netboot-amd64` 13.7 -> 13.8).
 */
function actualizarRecetaDesdePropuesta(
  recetaActual: AuxRecipe,
  cruda: CodexCrudoPropuesta,
  marcaTemporalIso: string,
): { receta: AuxRecipe; modificada: boolean } {
  const recetaCruda = cruda.recipe;
  if (!recetaCruda || typeof recetaCruda !== 'object') {
    return { receta: recetaActual, modificada: false };
  }

  const versionNueva = sanearTexto(cruda.release, recetaActual.release, 64);
  const tituloNuevo = sanearTexto(recetaCruda.label, recetaActual.title, 160);
  const kernelUrl = validarUrlOpcional(recetaCruda.kernel_url);
  const initrdUrl = validarUrlOpcional(recetaCruda.initrd_url);
  const argsKernel = sanearTexto(recetaCruda.kernel_args, '', 512);

  let comandosNuevos = recetaActual.commands;
  if (kernelUrl && initrdUrl) {
    comandosNuevos = [
      `kernel ${kernelUrl}${argsKernel ? ` ${argsKernel}` : ''}`,
      `initrd ${initrdUrl}`,
      'boot',
      '',
    ].join('\n');
  }

  let componentesNuevos: RecipeComponent[] | undefined = recetaActual.components;
  if (Array.isArray(cruda.components) && cruda.components.length > 0) {
    const validos: RecipeComponent[] = [];
    for (const comp of cruda.components) {
      const urlComp = validarUrlOpcional(comp.original_url);
      if (!urlComp) continue;
      validos.push({
        original_url: urlComp,
        filename: sanearTexto(comp.filename, urlComp.split('/').pop() || 'component', 160),
        sha256:
          typeof comp.sha256 === 'string' && LOGOS_SHA256.test(comp.sha256.trim())
            ? comp.sha256.trim().toLowerCase()
            : null,
        size_bytes:
          typeof comp.size_bytes === 'number' && Number.isFinite(comp.size_bytes) && comp.size_bytes >= 0
            ? Math.round(comp.size_bytes)
            : 0,
        http_status: typeof comp.http_status === 'number' ? comp.http_status : 200,
        checked_at: sanearTexto(comp.checked_at, marcaTemporalIso, 64),
        http_verified: comp.http_verified !== false,
      });
    }
    if (validos.length > 0) {
      componentesNuevos = validos;
    }
  }

  const modificada =
    versionNueva !== recetaActual.release ||
    tituloNuevo !== recetaActual.title ||
    comandosNuevos !== recetaActual.commands;

  if (!modificada) {
    return { receta: recetaActual, modificada: false };
  }

  return {
    modificada: true,
    receta: {
      ...recetaActual,
      title: tituloNuevo,
      release: versionNueva,
      original_url: kernelUrl || recetaActual.original_url,
      commands: comandosNuevos,
      components: componentesNuevos,
      checked_at: marcaTemporalIso,
      url_verified: true,
    },
  };
}

// A filtered crawl is evidence for specific IDs, not a replacement catalog.
// Several distinct boot targets can share one URL. Keep those identities and
// deduplicate only genuinely new URLs. Remote records never grant boot approval.
function integrarSeleccion(
  base: CatalogEntry[], recetas: AuxRecipe[], filas: CodexCrudoPropuesta[],
  fecha: string, actualizado: string, autor: string, origen: string,
): WeeklyProposalMergeResult {
  const lista = base.slice();
  const indices = new Map(base.map((e, i) => [e.id, i]));
  const urls = new Set(base.map(e => claveCanonicaUrl(e.original_url)));
  const vistos = new Set<string>();
  const cambios: WeeklyProposalUpdateItem[] = [];
  const altas: WeeklyProposalAddedItem[] = [];
  const omitidas: WeeklyProposalSkippedItem[] = [];
  const repetidas: string[] = [];
  let iguales = 0;

  for (const [i, fila] of filas.entries()) {
    const id = sanearTexto(fila?.id);
    const omitir = (reason: string) => omitidas.push({id:id || 'row-'+i, reason});
    if (!/^[a-zA-Z0-9_.-]{1,160}$/.test(id) || id in Object.prototype || fila.ia_proposal_owner !== 'Avatar') {
      omitir('Invalid selection ID or origin'); continue;
    }
    const val = validarUrlPublicaPropuesta(fila.original_url);
    if (val.ok === false) { omitir(val.razon); continue; }
    const url = val.url;
    const clave = claveCanonicaUrl(url);
    const pos = indices.get(id);
    const previa = pos === undefined ? undefined : base[pos];
    if (vistos.has(id) || (!previa && urls.has(clave))) { repetidas.push(id); continue; }
    if (previa && claveCanonicaUrl(previa.original_url) !== clave) {
      omitir('URL changed for an existing ID'); continue;
    }

    const padre = sanearTexto(fila.parent_entry_id);
    const raiz = indices.get(padre);
    if (!previa && (!url.startsWith('https://') || raiz === undefined || base[raiz].family !== fila.family)) {
      omitir('New variants require HTTPS and a known parent in the same family'); continue;
    }
    const obs = fila.audit;
    const marca = sanearTexto(obs?.checked_at);
    const codigo = obs?.http_status;
    if (obs?.verified !== true || obs.status !== 'reachable' || typeof codigo !== 'number'
        || !Number.isInteger(codigo) || codigo < 200 || codigo >= 300 || !Number.isFinite(Date.parse(marca))
        || Date.parse(marca) > Date.parse(actualizado)) {
      omitir('Missing successful dated HTTP observation'); continue;
    }
    vistos.add(id);
    if (previa && Date.parse(previa.audit.checked_at) >= Date.parse(marca)) { iguales++; continue; }
    const sha = extraerKryptosSha256(fila);
    if ((fila.sha256 && !sha) || (sha && previa?.sha256 && previa.sha256.toLowerCase() !== sha)) {
      omitir('Invalid or conflicting SHA-256'); continue;
    }
    const nueva = construirEntradaNueva(fila, id, url, marca);
    const ant = previa || nueva;
    const item: CatalogEntry = {
      ...ant,
      // Preserve the operator's status bits and identity. Object-valued AI
      // flags belong in provenance, never in the 24-bit PASCDE word.
      identity: previa?.identity || 'discovered-'+id,
      parent_entry_id: previa ? previa.parent_entry_id : padre,
      ia_proposal_owner: 'Avatar',
      ia_proposal_bit: fila.ia_proposal_bit === true,
      preset: sanearTexto(fila.preset, '', 32),
      availability: ant.availability | 4,
      known_mask: ant.known_mask | (1 << 18),
      has_recipe: previa?.has_recipe ?? false,
      size_bytes: Number.isSafeInteger(nueva.size_bytes) && nueva.size_bytes > 0 ? nueva.size_bytes : ant.size_bytes,
      sha256: ant.sha256 || sha,
      checksum_source: ant.checksum_source || validarUrlOpcional(fila.checksum_source),
      audit: {
        ...ant.audit, status:'reachable', verified:true, http_status:codigo, checked_at:marca,
        // Links and digest declarations alone do not verify any payload.
        integrity: previa?.sha256 ? previa.audit.integrity : sha ? 'sha256-declared' : 'unhashed',
      },
    };
    if (previa && pos !== undefined) {
      lista[pos] = item;
      cambios.push({id, name:item.name, family:item.family, previous_release:previa.release,
        next_release:item.release, url_changed:false, sha_updated:item.sha256 !== previa.sha256,
        size_updated:item.size_bytes !== previa.size_bytes, recipe_updated:false,
        size_bytes:item.size_bytes, sha256:item.sha256});
    } else {
      urls.add(clave);
      lista.push(item);
      altas.push({id, name:item.name, family:item.family, release:item.release, architecture:item.architecture,
        size_bytes:item.size_bytes, sha256:item.sha256, http_verified:true, source_sweep:marca});
    }
  }
  if (!iguales && !cambios.length && !altas.length) throw new Error('La selección no contiene observaciones admisibles.');
  return {
    summary: {
      schema:'aux-catalog-v8', version:fecha+'-avatar', source_version:origen, timestamp:fecha, updated_at:actualizado,
      author:autor, note:'Selección filtrada de Avatar. El estado HTTP procede del rastreo importado. La integridad de las imágenes y el arranque se comprueban por separado.',
      proposal_entries_count:filas.length, updated_count:cambios.length, added_count:altas.length,
      deduped_count:repetidas.length, skipped_count:omitidas.length,
      preserved_existing_count:base.length-cambios.length,
      highlights:cambios.filter(c=>c.sha_updated || c.size_updated).slice(0,24),
    },
    merged_entries:lista, merged_recipes:recetas.slice(), updated:cambios, added:altas, skipped:omitidas,
    deduped_ids:repetidas, unchanged_count:iguales, total_families:new Set(lista.map(e=>e.family)).size,
  };
}

/**
 * Valida, deduplica y fusiona una propuesta semanal `aux-catalog-v8` sobre el
 * catálogo actual de AUX sin perder ninguna entrada previa ni sobreescribir
 * decisiones manuales PASCDE (prioridad `P` y política `CDE`).
 */
export function fusionarPropuestaSemanal(
  entradasActuales: CatalogEntry[],
  recetasActuales: AuxRecipe[],
  documentoBruto: unknown,
): WeeklyProposalMergeResult {
  if (!documentoBruto || typeof documentoBruto !== 'object' || Array.isArray(documentoBruto)) {
    throw new Error('Weekly proposal must be a JSON object with schema "aux-catalog-v8".');
  }

  const doc = documentoBruto as DocumentoPropuestaCrudo;
  const esquema = sanearTexto(doc.schema, '', 64);
  if (esquema !== 'aux-catalog-v8') {
    throw new Error(`Unsupported proposal schema "${esquema || 'missing'}". Expected "aux-catalog-v8".`);
  }

  if (!Array.isArray(doc.entries) || doc.entries.length === 0) {
    throw new Error('Weekly proposal contains no catalog entries.');
  }
  if (doc.entries.length > LIMES_ENTRADAS_PROPUESTA) {
    throw new Error(
      `Weekly proposal contains ${doc.entries.length} entries, exceeding the ${LIMES_ENTRADAS_PROPUESTA}-entry safety limit.`,
    );
  }

  const metaCruda = doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {};
  const versionPropuesta = sanearTexto(metaCruda.version, 'weekly-proposal', 96);
  const marcaFecha = sanearTexto(metaCruda.Timestamp || metaCruda.timestamp, new Date().toISOString().slice(0, 10), 32);
  const marcaUpdatedAt = sanearTexto(doc.updated_at, new Date().toISOString(), 64);
  const autorPropuesta = sanearTexto(metaCruda['Author & Credits'] || metaCruda.author, 'https://www.alawise.es/1-s', 160);
  const notaPropuesta = sanearTexto(metaCruda.note, 'Weekly catalog proposal.', 400);

  if (doc.entries.every(fila => fila?.ia_proposal_owner === 'Avatar')) {
    if (!Number.isFinite(Date.parse(marcaUpdatedAt)) || !Number.isFinite(Date.parse(marcaFecha))) {
      throw new Error('Fecha de propuesta inválida.');
    }
    return integrarSeleccion(entradasActuales, recetasActuales, doc.entries, marcaFecha.slice(0,10),
      marcaUpdatedAt, autorPropuesta, versionPropuesta);
  }

  const idsActuales = new Set(entradasActuales.map((e) => e.id));
  const rechazadas: WeeklyProposalSkippedItem[] = [];
  const idsDeduplicados: string[] = [];

  // Paso 1 (Custos + Katharsis): validar cada entrada y deduplicar URLs canónicas dentro de la propuesta
  const seleccionPorUrl = new Map<string, { cruda: CodexCrudoPropuesta; id: string; url: string; puntaje: number }>();
  const idsVistosEnPropuesta = new Set<string>();

  for (let indice = 0; indice < doc.entries.length; indice += 1) {
    const item = doc.entries[indice];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      rechazadas.push({ id: `index-${indice}`, reason: 'Entry is not a valid object.' });
      continue;
    }

    const cruda = item as CodexCrudoPropuesta;
    const idSeguro = sanearTexto(cruda.id, '', 160);
    if (!idSeguro || CLAVES_PROHIBIDAS.has(idSeguro)) {
      rechazadas.push({ id: `index-${indice}`, reason: 'Missing or unsafe entry id.' });
      continue;
    }
    if (idsVistosEnPropuesta.has(idSeguro)) {
      idsDeduplicados.push(idSeguro);
      continue;
    }

    const validacionUrl = validarUrlPublicaPropuesta(cruda.original_url);
    if (validacionUrl.ok === false) {
      rechazadas.push({ id: idSeguro, reason: validacionUrl.razon });
      continue;
    }

    idsVistosEnPropuesta.add(idSeguro);
    const claveUrl = claveCanonicaUrl(validacionUrl.url);
    const puntaje = puntuarCandidataDuplicada(cruda, idsActuales);
    const previa = seleccionPorUrl.get(claveUrl);

    if (!previa) {
      seleccionPorUrl.set(claveUrl, { cruda, id: idSeguro, url: validacionUrl.url, puntaje });
    } else if (puntaje > previa.puntaje) {
      idsDeduplicados.push(previa.id);
      seleccionPorUrl.set(claveUrl, { cruda, id: idSeguro, url: validacionUrl.url, puntaje });
    } else {
      idsDeduplicados.push(idSeguro);
    }
  }

  // Paso 2 (Synkrisis + Phulax): fusionar sobre una copia del catálogo actual preservando todos los registros previos
  const entradasFusionadas = entradasActuales.map((e) => ({ ...e, audit: { ...e.audit } }));
  const indicePorId = new Map<string, number>();
  const indicePorUrl = new Map<string, number>();
  entradasFusionadas.forEach((entrada, idx) => {
    indicePorId.set(entrada.id, idx);
    if (entrada.original_url) {
      indicePorUrl.set(claveCanonicaUrl(entrada.original_url), idx);
    }
  });

  const recetasFusionadas = recetasActuales.map((r) => ({ ...r }));
  const indiceRecetaPorId = new Map<string, number>();
  recetasFusionadas.forEach((receta, idx) => {
    indiceRecetaPorId.set(receta.id, idx);
  });

  const actualizadas: WeeklyProposalUpdateItem[] = [];
  const agregadas: WeeklyProposalAddedItem[] = [];
  let sinCambios = 0;

  for (const candidata of seleccionPorUrl.values()) {
    const { cruda, id, url } = candidata;
    const claveUrl = claveCanonicaUrl(url);
    const posExistente = indicePorId.get(id) ?? indicePorUrl.get(claveUrl);

    const shaNuevo = extraerKryptosSha256(cruda);
    const tamanoNuevo =
      typeof cruda.size_bytes === 'number' && Number.isFinite(cruda.size_bytes) && cruda.size_bytes > 0
        ? Math.round(cruda.size_bytes)
        : 0;
    const httpVerificado = detectarVerificacionHttp(cruda, shaNuevo, tamanoNuevo);

    if (posExistente !== undefined) {
      const actual = entradasFusionadas[posExistente];
      const versionProp = sanearTexto(cruda.release, '', 80);
      const versionSiguiente =
        versionProp && versionProp !== 'pinned-url'
          ? versionProp
          : actual.release;

      const cambioVersion = versionSiguiente !== actual.release;
      const cambioUrl = url !== actual.original_url;
      const cambioSha = Boolean(shaNuevo && shaNuevo !== actual.sha256);
      const cambioTamano = Boolean(tamanoNuevo > 0 && tamanoNuevo !== actual.size_bytes);

      // Comprobar si también trae actualización de receta netboot
      let cambioReceta = false;
      const posReceta = indiceRecetaPorId.get(actual.id);
      if (posReceta !== undefined && cruda.recipe) {
        const resReceta = actualizarRecetaDesdePropuesta(recetasFusionadas[posReceta], cruda, marcaUpdatedAt);
        if (resReceta.modificada) {
          recetasFusionadas[posReceta] = resReceta.receta;
          cambioReceta = true;
        }
      }

      if (cambioVersion || cambioUrl || cambioSha || cambioTamano || cambioReceta) {
        const indiceFuenteNuevo = validarUrlOpcional(cruda.source_index) || actual.source_index;
        const fuenteSumasNueva =
          validarUrlOpcional(cruda.checksum_source) ||
          (cambioSha ? indiceFuenteNuevo || actual.checksum_source : actual.checksum_source);
        const disponibilidadSiguiente = httpVerificado ? actual.availability | 4 : actual.availability;
        const mascaraSiguiente = httpVerificado ? actual.known_mask | (1 << 18) : actual.known_mask;

        entradasFusionadas[posExistente] = {
          ...actual,
          release: versionSiguiente,
          original_url: url,
          source_index: indiceFuenteNuevo,
          sha256: shaNuevo || actual.sha256,
          checksum_source: fuenteSumasNueva,
          size_bytes: tamanoNuevo > 0 ? tamanoNuevo : actual.size_bytes,
          identity: sanearTexto(cruda.identity, actual.identity, 128),
          has_recipe: actual.has_recipe || Boolean(cruda.recipe),
          // Preserva explícitamente `policy` y `priority` del operador
          policy: actual.policy,
          priority: actual.priority,
          availability: disponibilidadSiguiente,
          known_mask: mascaraSiguiente,
          audit: {
            ...actual.audit,
            status: httpVerificado ? 'reachable' : actual.audit.status,
            verified: httpVerificado ? true : actual.audit.verified,
            http_status: httpVerificado ? 200 : actual.audit.http_status,
            checked_at: marcaUpdatedAt,
            integrity:
              shaNuevo || actual.sha256
                ? 'official-sha256-matched'
                : actual.audit.integrity,
          },
        };

        actualizadas.push({
          id: actual.id,
          name: actual.name,
          family: actual.family,
          previous_release: actual.release,
          next_release: versionSiguiente,
          url_changed: cambioUrl,
          sha_updated: cambioSha,
          size_updated: cambioTamano,
          recipe_updated: cambioReceta,
          size_bytes: tamanoNuevo > 0 ? tamanoNuevo : actual.size_bytes,
          sha256: shaNuevo || actual.sha256,
        });
      } else {
        // Sin cambios de versión/URL/SHA/tamaño: opcionalmente promociona verificación HTTP si aún estaba pendiente
        if (httpVerificado && !actual.audit.verified) {
          entradasFusionadas[posExistente] = {
            ...actual,
            availability: actual.availability | 4,
            known_mask: actual.known_mask | (1 << 18),
            audit: {
              ...actual.audit,
              status: 'reachable',
              verified: true,
              http_status: actual.audit.http_status ?? 200,
              checked_at: marcaUpdatedAt,
            },
          };
        }
        sinCambios += 1;
      }
    } else {
      // Nueva entrada verificada de la propuesta
      const nuevaEntrada = construirEntradaNueva(cruda, id, url, marcaUpdatedAt);
      const nuevaPos = entradasFusionadas.length;
      entradasFusionadas.push(nuevaEntrada);
      indicePorId.set(nuevaEntrada.id, nuevaPos);
      indicePorUrl.set(claveUrl, nuevaPos);

      agregadas.push({
        id: nuevaEntrada.id,
        name: nuevaEntrada.name,
        family: nuevaEntrada.family,
        release: nuevaEntrada.release,
        architecture: nuevaEntrada.architecture,
        size_bytes: nuevaEntrada.size_bytes,
        sha256: nuevaEntrada.sha256,
        http_verified: nuevaEntrada.audit.verified,
        source_sweep: sanearTexto(cruda.provenance?.sweep_date, '', 32) || undefined,
      });
    }
  }

  // Ordenar actualizaciones priorizando saltos de versión y luego por familia/ID
  actualizadas.sort((a, b) => {
    const aSalto = a.previous_release !== a.next_release ? 1 : 0;
    const bSalto = b.previous_release !== b.next_release ? 1 : 0;
    if (aSalto !== bSalto) return bSalto - aSalto;
    return compareVersionStrings(b.next_release, a.next_release) || a.id.localeCompare(b.id);
  });

  // Ordenar incorporaciones destacando la familia oficial `aux` primero
  agregadas.sort((a, b) => {
    const aAux = a.family === 'aux' ? 0 : 1;
    const bAux = b.family === 'aux' ? 0 : 1;
    if (aAux !== bAux) return aAux - bAux;
    return a.family.localeCompare(b.family) || a.id.localeCompare(b.id);
  });

  const familiasTotales = new Set(entradasFusionadas.map((e) => e.family)).size;
  const preservadasSinTocar = Math.max(0, entradasActuales.length - actualizadas.length - sinCambios);

  const resumen: WeeklyProposalSummary = {
    schema: esquema,
    version: versionPropuesta,
    timestamp: marcaFecha,
    updated_at: marcaUpdatedAt,
    author: autorPropuesta,
    note: notaPropuesta,
    proposal_entries_count: doc.entries.length,
    updated_count: actualizadas.length,
    added_count: agregadas.length,
    deduped_count: idsDeduplicados.length,
    skipped_count: rechazadas.length,
    preserved_existing_count: preservadasSinTocar,
    highlights: actualizadas.slice(0, 24),
  };

  return {
    summary: resumen,
    merged_entries: entradasFusionadas,
    merged_recipes: recetasFusionadas,
    updated: actualizadas,
    added: agregadas,
    skipped: rechazadas,
    deduped_ids: idsDeduplicados,
    unchanged_count: sinCambios,
    total_families: familiasTotales,
  };
}
