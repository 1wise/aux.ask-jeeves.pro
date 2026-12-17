/**
 * ============================================================================
 * AUX 8.1-beta.1 · TABULARIUM (REGISTRO DE CRAWLS Y MENÚS iPXE)
 * ============================================================================
 * Timestamp        : 2026-12-17
 * Version          : 8.1-beta.1
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Gestiona la política y estructuras del registro compartido de rastreos
 *   (crawls) y menús `#!ipxe` ejecutados sobre el servicio AUX / 1wise.
 *
 * Regla ética y de privacidad innegociable:
 *   - Los rastreos de catálogo/fuentes y los menús iPXE generados en AUX o
 *     con modelos alojados por 1wise se archivan en el registro compartido.
 *   - Si paga el cliente con su propia clave Origin API ("Insert Coin"),
 *     no es cosa nuestra: `record_client_paid_api` es siempre `false` y el
 *     tráfico pagado por el cliente jamás se guarda en el registro.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - tabularium  (lat. archivo público) : estado estructurado del registro
 *   - clausula    (lat. regla/cláusula)  : guardia de privacidad cliente vs servicio
 *   - acta        (lat. actas/entradas)  : registros individuales de crawl o menú
 * ============================================================================
 */

export type OrigenFacturacion = 'service' | 'client';
export type TipoActaRegistro = 'crawl' | 'menu';

export interface PoliticaRegistroAux {
  enabled: boolean;
  storage_file: string;
  record_crawls: boolean;
  record_ipxe_menus: boolean;
  record_client_paid_api: boolean;
  max_crawl_records: number;
  max_menu_records: number;
}

export interface RegistroCrawl {
  id: string;
  recorded_at: string;
  kind: 'catalog-sweep' | 'source-run' | 'candidate-probe';
  target_id: string;
  family: string;
  level: number;
  status: string;
  http_status: number | null;
  url: string;
  discovered_variants: number;
  summary: string;
  origin: 'aux-service';
}

export interface RegistroMenuIpxe {
  id: string;
  recorded_at: string;
  recipe_id: string;
  title: string;
  family: string;
  release: string;
  architecture: string;
  boot_mode: string;
  commands: string;
  source_entry_id: string;
  model: string;
  origin: 'aux-local-ai' | 'aux-manual';
}

export interface EstadoTabularium {
  schema: 'aux-registry-v1';
  updated_at: string;
  policy: PoliticaRegistroAux;
  totals: {
    crawls: number;
    menus: number;
  };
  crawls: RegistroCrawl[];
  menus: RegistroMenuIpxe[];
}

export interface DecisionRegistro {
  permitido: boolean;
  motivo:
    | 'ok'
    | 'client_paid_private'
    | 'registry_disabled'
    | 'crawls_disabled'
    | 'menus_disabled';
}

/**
 * Guardia central de privacidad del registro AUX:
 * Si paga el cliente (`origin === 'client'`), nunca se archiva en el registro
 * compartido mientras `record_client_paid_api` sea `false` (valor obligatorio).
 */
export function debeRegistrarOperacion(
  origenFacturacion: OrigenFacturacion,
  tipo: TipoActaRegistro,
  politica: PoliticaRegistroAux,
): DecisionRegistro {
  if (origenFacturacion === 'client' && !politica.record_client_paid_api) {
    return { permitido: false, motivo: 'client_paid_private' };
  }
  if (!politica.enabled) {
    return { permitido: false, motivo: 'registry_disabled' };
  }
  if (tipo === 'crawl' && !politica.record_crawls) {
    return { permitido: false, motivo: 'crawls_disabled' };
  }
  if (tipo === 'menu' && !politica.record_ipxe_menus) {
    return { permitido: false, motivo: 'menus_disabled' };
  }
  return { permitido: true, motivo: 'ok' };
}

/** Limpia una cadena para almacenamiento seguro y acotado en JSON. */
function limpiarTexto(valor: unknown, maxLen: number): string {
  return String(valor ?? '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, maxLen);
}

/** Crea un estado vacío de Tabularium a partir de la política configurada. */
export function crearTabulariumVacio(politica: PoliticaRegistroAux): EstadoTabularium {
  return {
    schema: 'aux-registry-v1',
    updated_at: new Date().toISOString(),
    policy: { ...politica },
    totals: { crawls: 0, menus: 0 },
    crawls: [],
    menus: [],
  };
}

/**
 * Inserta un registro de crawl al principio del historial con rotación FIFO
 * respetando `max_crawl_records` definido en `aux.config.json`.
 */
export function anexarRegistroCrawl(
  estado: EstadoTabularium,
  entrada: Omit<RegistroCrawl, 'id' | 'recorded_at' | 'origin'> & {
    id?: string;
    recorded_at?: string;
  },
): EstadoTabularium {
  const ahora = entrada.recorded_at || new Date().toISOString();
  const acta: RegistroCrawl = {
    id: entrada.id || `crw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    recorded_at: ahora,
    kind: entrada.kind,
    target_id: limpiarTexto(entrada.target_id, 120),
    family: limpiarTexto(entrada.family, 60),
    level: Number.isFinite(entrada.level) ? Math.max(0, Math.min(3, Math.trunc(entrada.level))) : 1,
    status: limpiarTexto(entrada.status, 40),
    http_status: typeof entrada.http_status === 'number' && Number.isFinite(entrada.http_status)
      ? Math.trunc(entrada.http_status)
      : null,
    url: limpiarTexto(entrada.url, 500),
    discovered_variants: Math.max(0, Math.trunc(Number(entrada.discovered_variants) || 0)),
    summary: limpiarTexto(entrada.summary, 320),
    origin: 'aux-service',
  };

  const limite = Math.max(10, estado.policy.max_crawl_records || 5000);
  const siguienteLista = [acta, ...estado.crawls].slice(0, limite);

  return {
    ...estado,
    updated_at: ahora,
    crawls: siguienteLista,
    totals: {
      crawls: siguienteLista.length,
      menus: estado.menus.length,
    },
  };
}

/**
 * Inserta un menú/receta `#!ipxe` al principio del historial (deduplicando si
 * coincide `recipe_id` y `commands`), respetando `max_menu_records`.
 */
export function anexarRegistroMenu(
  estado: EstadoTabularium,
  entrada: Omit<RegistroMenuIpxe, 'id' | 'recorded_at'> & {
    id?: string;
    recorded_at?: string;
  },
): EstadoTabularium {
  const ahora = entrada.recorded_at || new Date().toISOString();
  const recipeIdLimpio = limpiarTexto(entrada.recipe_id, 120);
  const comandosLimpios = limpiarTexto(entrada.commands, 4000);
  const acta: RegistroMenuIpxe = {
    id: entrada.id || `mnu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    recorded_at: ahora,
    recipe_id: recipeIdLimpio,
    title: limpiarTexto(entrada.title, 160),
    family: limpiarTexto(entrada.family, 60),
    release: limpiarTexto(entrada.release, 60),
    architecture: limpiarTexto(entrada.architecture, 32),
    boot_mode: limpiarTexto(entrada.boot_mode, 32),
    commands: comandosLimpios,
    source_entry_id: limpiarTexto(entrada.source_entry_id, 120),
    model: limpiarTexto(entrada.model, 96),
    origin: entrada.origin,
  };

  const sinDuplicado = estado.menus.filter(
    (m) => !(m.recipe_id === acta.recipe_id && m.commands === acta.commands),
  );
  const limite = Math.max(10, estado.policy.max_menu_records || 2000);
  const siguienteLista = [acta, ...sinDuplicado].slice(0, limite);

  return {
    ...estado,
    updated_at: ahora,
    menus: siguienteLista,
    totals: {
      crawls: estado.crawls.length,
      menus: siguienteLista.length,
    },
  };
}
