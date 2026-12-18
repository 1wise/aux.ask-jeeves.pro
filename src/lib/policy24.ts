/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Motor de Palabra 24-Bit PASCDE (SCHEMA-8)
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Porte fiel de `auxlib/policy24.py` y `auxlib/status_view.py` (AUX 8.0.1):
 *   codifica, decodifica y deriva reglas de combinación sobre la palabra
 *   hexadecimal de 24 bits PASCDE:
 *     - P (bits 23–20, editable): Prioridad y ordenación sectorial (IA, Obligatorio, Tendencia, Usuario).
 *     - A (bits 19–16, observación): Disponibilidad real observada (Bastion, Origen, SSD, RAM).
 *     - S (bits 15–12, observación): Estado verificado del ciclo (Login, Receta, Despliegue, Fuente).
 *     - C (bits 11–8,  editable): Política del rastreador y candidatura PXE.
 *     - D (bits 7–4,   editable): Política de descarga, actualización, preservación y archivo.
 *     - E (bits 3–0,   editable): Destinos deseados (Bastion, Origen, SSD, RAM).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - codex (latín): palabra entera de 24 bits (6 dígitos hexadecimales).
 *   - taxis (griego): prioridad y ordenación del nibble P.
 *   - nomos (griego): reglas de combinación derivadas (Archive -> Preserve, etc.).
 *   - veritas (latín): observaciones verificadas A/S y fusión de instantáneas.
 *   - chronos (griego): caducidad y tolerancia temporal de `aux-status-v1`.
 * ============================================================================
 */

import type { CatalogEntry } from '../types/aux';

// ---------------------------------------------------------------------------
// Constantes exactas de máscara de bits (SCHEMA-8 / auxlib/policy24.py)
// ---------------------------------------------------------------------------

// Nibble E (bits 3–0): Destinos deseados
export const BIT_RAM = 0x001;
export const BIT_SSD = 0x002;
export const BIT_ORIGIN = 0x004;
export const BIT_BASTION = 0x008;

// Nibble D (bits 7–4): Adquisición y retención
export const BIT_DOWNLOAD = 0x010;
export const BIT_UPDATE = 0x020;
export const BIT_PRESERVE = 0x040;
export const BIT_ARCHIVE = 0x080;

// Nibble C (bits 11–8): Profundidad de rastreo y descubrimiento PXE
export const BIT_CRAWL_1 = 0x100;
export const BIT_CRAWL_2 = 0x200;
export const BIT_PXE_CANDIDATE = 0x400;
export const BIT_RESOLVE = 0x800;

// Nibble P (bits 23–20): Prioridad editable (introducida en AUX 8.0.1)
export const PRIORITY_USER = 0x1;
export const PRIORITY_TREND = 0x2;
export const PRIORITY_MANDATORY = 0x4;
export const PRIORITY_AI_SECTOR = 0x8;

/** Máscara completa de bits de observación (A:19–16 y S:15–12). */
const MASCARA_VERITAS_AS = 0x0ff000;

/** Ventana de validez de una instantánea `aux-status-v1` (1 hora en ms). */
const CHRONOS_VALIDEZ_INSTANTANEA_MS = 3_600_000;

/** Tolerancia máxima de desfase horario futuro entre servidor y navegador (60 s). */
const CHRONOS_DESFASE_TOLERADO_MS = -60_000;

/** Especificación descriptiva de cada bit individual dentro de PASCDE. */
export interface RascdeBitSpec {
  bit: number;
  group: 'P' | 'A' | 'S' | 'C' | 'D' | 'E';
  label: string;
  readonly: boolean;
  description: string;
}

/** Especificación de los 6 nibbles (grupos de 4 bits) de la palabra PASCDE. */
export interface RascdeGroupSpec {
  id: 'P' | 'A' | 'S' | 'C' | 'D' | 'E';
  label: string;
  kind: 'observation' | 'policy';
  summary: string;
}

export const RASCDE_GROUPS: RascdeGroupSpec[] = [
  { id: 'P', label: 'Priority', kind: 'policy', summary: 'Ordering & sector selection (8.0.1)' },
  { id: 'A', label: 'Availability', kind: 'observation', summary: 'Observed artifact presence' },
  { id: 'S', label: 'State', kind: 'observation', summary: 'Verified pipeline & boot state' },
  { id: 'C', label: 'Crawler', kind: 'policy', summary: 'Resolution depth & PXE discovery' },
  { id: 'D', label: 'Download', kind: 'policy', summary: 'Acquisition & retention rules' },
  { id: 'E', label: 'Destinations', kind: 'policy', summary: 'Target storage & mirror locations' },
];

export const RASCDE_BITS: RascdeBitSpec[] = [
  // P: bits 23–20 (Prioridad editable en 8.0.1)
  { bit: 23, group: 'P', label: 'AI Sector', readonly: false, description: 'AI sector ranking hint within declared scope.' },
  { bit: 22, group: 'P', label: 'Mandatory', readonly: false, description: 'Mandatory resource ranked first in board ordering.' },
  { bit: 21, group: 'P', label: 'Trend', readonly: false, description: 'Sector trend priority within declared scope.' },
  { bit: 20, group: 'P', label: 'User', readonly: false, description: 'Explicit user-selected priority.' },
  // A: bits 19–16 (Disponibilidad observada — solo lectura)
  { bit: 19, group: 'A', label: 'Bastion', readonly: true, description: 'Observed in Bastion inventory snapshot (rsync/FTPS).' },
  { bit: 18, group: 'A', label: 'Origin', readonly: true, description: 'Upstream HTTP source verified reachable.' },
  { bit: 17, group: 'A', label: 'SSD', readonly: true, description: 'Observed present on persistent local SSD.' },
  { bit: 16, group: 'A', label: 'RAM', readonly: true, description: 'Observed staged in fast RAM netboot volume.' },
  // S: bits 15–12 (Estado observado — solo lectura)
  { bit: 15, group: 'S', label: 'Login', readonly: true, description: 'Attested real boot test reaching installer login prompt.' },
  { bit: 14, group: 'S', label: 'Recipe', readonly: true, description: 'Structured PXE or chroot recipe metadata exists.' },
  { bit: 13, group: 'S', label: 'Deploy', readonly: true, description: 'Deployed to at least one desired target location.' },
  { bit: 12, group: 'S', label: 'Source', readonly: true, description: 'Local cache holds verified downloaded artifact.' },
  // C: bits 11–8 (Política del rastreador)
  { bit: 11, group: 'C', label: 'Resolve', readonly: false, description: 'Allow resolving dynamic URLs to concrete versioned artifacts.' },
  { bit: 10, group: 'C', label: 'PXE', readonly: false, description: 'Flag as PXE candidate for recipe investigation (does not auto-approve).' },
  { bit: 9, group: 'C', label: 'Crawl 2', readonly: false, description: 'High bit of crawler depth level (0..3).' },
  { bit: 8, group: 'C', label: 'Crawl 1', readonly: false, description: 'Low bit of crawler depth level (0..3).' },
  // D: bits 7–4 (Política de descarga y retención)
  { bit: 7, group: 'D', label: 'Archive', readonly: false, description: 'Archive previous builds. Implicitly enforces preservation without deleting.' },
  { bit: 6, group: 'D', label: 'Preserve', readonly: false, description: 'Keep previous artifact identity intact alongside updates.' },
  { bit: 5, group: 'D', label: 'Update', readonly: false, description: 'Acquire newer upstream releases when resolved.' },
  { bit: 4, group: 'D', label: 'Download', readonly: false, description: 'Download artifact bytes into local cache.' },
  // E: bits 3–0 (Destinos deseados)
  { bit: 3, group: 'E', label: 'Bastion', readonly: false, description: 'Replicate to Bastion download mirror (independent SSD budget).' },
  { bit: 2, group: 'E', label: 'Origin', readonly: false, description: 'Retain upstream provenance link in published portal.' },
  { bit: 1, group: 'E', label: 'SSD', readonly: false, description: 'Deploy to persistent local SSD media pool.' },
  { bit: 0, group: 'E', label: 'RAM', readonly: false, description: 'Deploy to ephemeral high-speed RAM netboot pool.' },
];

/**
 * Analiza una cadena hexadecimal de anchura exacta (`1`, `3` o `6` caracteres).
 */
export function parseHex(valorHex: string, anchura: 1 | 3 | 6): number {
  const logosHex = anchura === 1 ? /^[0-9a-fA-F]$/ : anchura === 3 ? /^[0-9a-fA-F]{3}$/ : /^[0-9a-fA-F]{6}$/;
  if (!logosHex.test(valorHex)) {
    throw new Error(`Expected exactly ${anchura} hexadecimal character(s), received "${valorHex}".`);
  }
  return parseInt(valorHex, 16);
}

/**
 * Codifica los cuatro componentes (`P`, `A`, `S`, `CDE`) en una palabra
 * hexadecimal canónica de 6 caracteres (`PASCDE`, 24 bits).
 */
export function encodeWord24(
  politicaHex: string,
  disponibilidad = 0,
  estado = 0,
  taxisPrioridadHex = '0',
): string {
  const politicaNum = parseHex(politicaHex, 3);
  const taxisNum = parseHex(taxisPrioridadHex || '0', 1);
  if (!Number.isInteger(disponibilidad) || disponibilidad < 0 || disponibilidad > 15) {
    throw new Error('Availability nibble (A) must be an integer between 0 and 15.');
  }
  if (!Number.isInteger(estado) || estado < 0 || estado > 15) {
    throw new Error('State nibble (S) must be an integer between 0 and 15.');
  }
  const codex = ((taxisNum << 20) | (disponibilidad << 16) | (estado << 12) | politicaNum) >>> 0;
  return codex.toString(16).toUpperCase().padStart(6, '0');
}

/** Resultado estructurado al descomponer una palabra hexadecimal de 24 bits. */
export interface DecodedWord24 {
  priority: string;
  availability: number;
  state: number;
  policy: string;
}

/**
 * Decodifica una palabra hexadecimal `PASCDE` de 6 caracteres en sus 4 campos.
 */
export function decodeWord24(codexHex: string): DecodedWord24 {
  const numero = parseHex(codexHex, 6);
  return {
    priority: ((numero >>> 20) & 0xf).toString(16).toUpperCase(),
    availability: (numero >>> 16) & 0xf,
    state: (numero >>> 12) & 0xf,
    policy: (numero & 0xfff).toString(16).toUpperCase().padStart(3, '0'),
  };
}

/** Comportamiento efectivo y plan CLI derivados del nibble CDE de 12 bits. */
export interface DerivedPolicyActions {
  download: boolean;
  update: boolean;
  preserve: boolean;
  archive: boolean;
  archiveImpliesPreserve: boolean;
  locations: Array<'ram' | 'ssd' | 'origin' | 'bastion'>;
  localTargets: Array<'ram' | 'ssd' | 'bastion'>;
  crawlLevel: number;
  pxeCandidate: boolean;
  resolve: boolean;
  notes: string[];
  cliPlan: string[];
}

/**
 * Evalúa las reglas de combinación `SCHEMA-8` (`nomos`) sobre los 12 bits CDE:
 *   - `Archive` implica obligatoriamente `Preserve` aunque el bit 6 esté apagado.
 *   - `PXE Candidate` marca para investigación sin aprobar recetas automáticamente.
 *   - Genera un plan de comandos CLI en fases explícitas `--dry-run` / `--apply`.
 */
export function decodePolicyActions(politicaHex: string, recursoId = '<ID>'): DerivedPolicyActions {
  const mascara = parseHex(politicaHex, 3);
  const descargar = Boolean(mascara & BIT_DOWNLOAD);
  const actualizar = Boolean(mascara & BIT_UPDATE);
  const preservarExplicito = Boolean(mascara & BIT_PRESERVE);
  const archivar = Boolean(mascara & BIT_ARCHIVE);
  const preservarEfectivo = preservarExplicito || archivar;
  const archivoImplicaPreservar = archivar && !preservarExplicito;

  const destinos: Array<'ram' | 'ssd' | 'origin' | 'bastion'> = [];
  if (mascara & BIT_RAM) destinos.push('ram');
  if (mascara & BIT_SSD) destinos.push('ssd');
  if (mascara & BIT_ORIGIN) destinos.push('origin');
  if (mascara & BIT_BASTION) destinos.push('bastion');

  const destinosLocales = destinos.filter((locus): locus is 'ram' | 'ssd' | 'bastion' => locus !== 'origin');
  const nivelRastreo = (mascara >>> 8) & 0x3;
  const candidatoPxe = Boolean(mascara & BIT_PXE_CANDIDATE);
  const resolver = Boolean(mascara & BIT_RESOLVE);

  const notasNomos: string[] = [];
  if ((descargar || actualizar) && destinosLocales.length === 0) {
    notasNomos.push('Cache-only mode: acquires artifact into local cache without deploying to RAM, SSD, or Bastion.');
  }
  if (destinosLocales.length > 0 && !descargar && !actualizar) {
    notasNomos.push('Cache-required deploy: uses an existing cached source; stops with an explanation if cache is missing.');
  }
  if (destinos.includes('ram') && destinos.includes('ssd')) {
    notasNomos.push('Dual local pools: RAM and SSD targets are evaluated and pinned independently.');
  }
  if (destinos.includes('bastion')) {
    notasNomos.push('Bastion mirror enabled: independent offload budget derived from SSD capacity.');
  }
  if (archivoImplicaPreservar) {
    notasNomos.push('Archive implicitly enforces preservation of prior identities, even with Preserve unchecked.');
  } else if (preservarEfectivo && actualizar) {
    notasNomos.push('Preserve + Update: retains prior artifact identity while acquiring the new version separately.');
  }
  if (candidatoPxe) {
    notasNomos.push('PXE Candidate marks this resource for investigation only; it never auto-approves a boot recipe.');
  }
  if (destinos.length === 1 && destinos[0] === 'origin' && !descargar && !actualizar) {
    notasNomos.push('Origin reference only: preserves upstream provenance link with zero local storage transfer.');
  }

  const planEjecucion: string[] = [];
  if (resolver || nivelRastreo > 0) {
    planEjecucion.push(`./aux catalog refresh --resource ${recursoId} --apply`);
  }
  if (descargar || actualizar) {
    planEjecucion.push(`./aux download --resource ${recursoId} --dry-run`);
    planEjecucion.push(`./aux download --resource ${recursoId} --apply`);
  }
  if (destinosLocales.length > 0) {
    planEjecucion.push(`./aux deploy --resource ${recursoId} --dry-run`);
    planEjecucion.push(`./aux deploy --resource ${recursoId} --apply`);
  }
  planEjecucion.push(`./aux checkstatus --resource ${recursoId}`);
  planEjecucion.push(`./aux generate --apply`);

  return {
    download: descargar,
    update: actualizar,
    preserve: preservarEfectivo,
    archive: archivar,
    archiveImpliesPreserve: archivoImplicaPreservar,
    locations: destinos,
    localTargets: destinosLocales,
    crawlLevel: nivelRastreo,
    pxeCandidate: candidatoPxe,
    resolve: resolver,
    notes: notasNomos,
    cliPlan: planEjecucion,
  };
}

/**
 * Conmuta un bit individual del bloque editable CDE (bits 0..11).
 */
export function togglePolicyBit(politicaHex: string, indiceBit: number, activo: boolean): string {
  if (indiceBit < 0 || indiceBit > 11) {
    throw new Error(`Policy bits must be in range 0..11 (received bit ${indiceBit}).`);
  }
  const actual = parseHex(politicaHex, 3);
  const siguiente = activo ? actual | (1 << indiceBit) : actual & ~(1 << indiceBit);
  return siguiente.toString(16).toUpperCase().padStart(3, '0');
}

/**
 * Conmuta un bit individual del bloque editable de Prioridad P (bits 20..23).
 */
export function togglePriorityBit(taxisHex: string, indiceBit: number, activo: boolean): string {
  if (indiceBit < 20 || indiceBit > 23) {
    throw new Error(`Priority bits must be in range 20..23 (received bit ${indiceBit}).`);
  }
  const desplazamiento = indiceBit - 20;
  const actual = parseHex(taxisHex || '0', 1);
  const siguiente = activo ? actual | (1 << desplazamiento) : actual & ~(1 << desplazamiento);
  return siguiente.toString(16).toUpperCase();
}

/** Comprueba si el bit `indiceBit` (0..23) está encendido en la palabra `codexHex`. */
export function isBitSet(codexHex: string, indiceBit: number): boolean {
  const numero = parseHex(codexHex, 6);
  return Boolean(numero & (1 << indiceBit));
}

/**
 * Indica si un bit de observación (A:19–16 o S:15–12) cuenta con evidencia
 * activa en `mascaraConocimiento`. Los bits de política (P y CDE) siempre se
 * consideran conocidos.
 */
export function isObservationKnown(mascaraConocimiento: number, indiceBit: number): boolean {
  if (indiceBit < 12 || indiceBit >= 20) return true;
  return Boolean(mascaraConocimiento & (1 << indiceBit));
}

/**
 * Construye el documento exportable `catalog.json` (`aux-catalog-v8`)
 * conservando únicamente decisiones editables (P y CDE) y metadatos de origen,
 * sin contaminar el catálogo con observaciones transitorias A/S.
 */
export function buildCatalogExportDocument(entradas: CatalogEntry[], version: string) {
  return {
    schema: 'aux-catalog-v8',
    version,
    exported_at: new Date().toISOString(),
    entries: entradas.map((entrada) => ({
      id: entrada.id,
      name: entrada.name,
      family: entrada.family,
      release: entrada.release,
      architecture: entrada.architecture,
      kind: entrada.kind,
      artifact_type: entrada.artifact_type,
      original_url: entrada.original_url,
      source_index: entrada.source_index || undefined,
      sha256: entrada.sha256 || undefined,
      checksum_source: entrada.checksum_source || undefined,
      size_bytes: entrada.size_bytes || undefined,
      priority: entrada.priority || '0',
      policy: entrada.policy,
      identity: entrada.identity || undefined,
    })),
  };
}

/** Fila individual dentro de una instantánea `aux-status-v1`. */
export interface StatusSnapshotRow {
  id: string;
  word24: string;
  identity?: string;
  checked_at?: string;
  boot_test?: { status: string };
}

/** Documento de instantánea generado por `./aux checkstatus`. */
export interface StatusSnapshotInput {
  schema: string;
  checked_at: string;
  entries: StatusSnapshotRow[];
}

/**
 * Fusiona una instantánea firmada `aux-status-v1` sobre el catálogo activo:
 *   - Verifica vigencia temporal (<= 1 hora, con margen de 60 s de desfase reloj).
 *   - Comprueba coincidencia de identidad SHA-256 cuando ambos la declaran.
 *   - Actualiza exclusivamente las observaciones A/S y conserva intactos P y CDE.
 */
export function mergeStatusSnapshot(
  entradasActuales: CatalogEntry[],
  instantanea: StatusSnapshotInput,
  chronosAhoraMs = Date.now(),
): { entries: CatalogEntry[]; updatedCount: number } {
  if (instantanea.schema !== 'aux-status-v1' || !Array.isArray(instantanea.entries)) {
    throw new Error('Snapshot must use schema "aux-status-v1" produced by aux checkstatus.');
  }

  const chronosInstantaneaMs = Date.parse(instantanea.checked_at);
  const edadMs = chronosAhoraMs - chronosInstantaneaMs;
  if (!Number.isFinite(edadMs) || edadMs < CHRONOS_DESFASE_TOLERADO_MS || edadMs > CHRONOS_VALIDEZ_INSTANTANEA_MS) {
    throw new Error('Snapshot has expired (> 1 hour old) or has an invalid timestamp; re-run checkstatus.');
  }

  const indicePorId = new Map<string, StatusSnapshotRow>();
  for (const fila of instantanea.entries) {
    decodeWord24(fila.word24);
    indicePorId.set(fila.id, fila);
  }

  let contadorActualizados = 0;
  const entradasFusionadas = entradasActuales.map((entrada) => {
    const fila = indicePorId.get(entrada.id);
    if (!fila) return entrada;
    if (entrada.identity && fila.identity && fila.identity !== entrada.identity) {
      throw new Error(`Snapshot identity mismatch for resource "${entrada.id}".`);
    }
    const decodificada = decodeWord24(fila.word24);
    contadorActualizados += 1;

    // Preserva los bits editables P y CDE; actualiza exclusivamente las observaciones A/S
    return {
      ...entrada,
      availability: decodificada.availability,
      state: decodificada.state,
      known_mask: MASCARA_VERITAS_AS,
      audit: {
        ...entrada.audit,
        checked_at: fila.checked_at || instantanea.checked_at,
        boot_test: fila.boot_test?.status || entrada.audit.boot_test,
      },
    };
  });

  if (contadorActualizados === 0) {
    throw new Error('No matching resource entries were found for the active catalog.');
  }

  return { entries: entradasFusionadas, updatedCount: contadorActualizados };
}

/**
 * Formatea un tamaño en bytes a unidades binarias IEC legibles (`B`, `KiB`, `MiB`, `GiB`, `TiB`).
 */
export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return 'Unknown';
  const unidades = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let indice = 0;
  let valor = bytes;
  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024;
    indice += 1;
  }
  return `${valor >= 10 || indice === 0 ? valor.toFixed(0) : valor.toFixed(1)} ${unidades[indice]}`;
}
