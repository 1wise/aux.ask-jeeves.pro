/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 · MOTOR IA ASK-JEEVES (CRAWLER URL IA + IPXE COOKMASTER IA)
 * ============================================================================
 * Timestamp: 2026-12-18
 * Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Asegura que los motores IA de `aux.ask-jeeves.pro` operen estrictamente
 *   anclados sobre los recursos reales y verificados del catálogo AUX (685+
 *   entradas, 161 familias y recetas iPXE):
 *   1. `buscarCandidatosCatalogo`: pre-selecciona los recursos más relevantes
 *      (con soporte ES/EN y diversidad por familia).
 *   2. `sanearRecomendacionesIa`: valida cada `entry_id` recomendado contra el
 *      mapa autoritativo del servidor para impedir alucinaciones.
 *   3. `sanearRecetaCookmasterIa`: valida y ensambla recetas `#!ipxe` seguras
 *      del motor **iPXE Cookmaster IA**, bloqueando metacaracteres de shell,
 *      saltos de línea y direcciones privadas/locales.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - nous           (gr. νοῦς, intelecto) : motor de razonamiento sobre el catálogo
 *   - lemmata        (gr. λήμματα)         : tokens normalizados de la consulta
 *   - codex          (lat. entrada)        : recurso verificado del catálogo AUX
 *   - coquus         (lat. cocinero)       : iPXE Cookmaster IA (recetas netboot)
 * ============================================================================
 */

import { PHAROS_ASK_JEEVES } from './edition.ts';
import type { AuxRecipe, CatalogEntry } from '../types/aux';
import { clasificarCategoriaRecurso, type CategoriaCatalogo } from './variants.ts';
import { validarUrlPublicaPropuesta } from './proposal.ts';

/** Modos operativos admitidos por el Motor AI de Ask-Jeeves. */
export type ModoMotorIa = 'crawler-url' | 'ipxe-cookmaster' | 'recommend';

/** Perfiles oficiales del catálogo de integración de modelos de `ask-jeeves.pro` v0.1.7. */
export type PerfilModeloAskJeeves = 'local' | 'proveedor';

/** Protocolos de integración admitidos en servidor para las familias de API de origen. */
export type ProtocoloProveedorIa =
  | 'gemini-interactions'
  | 'openai-compatible'
  | 'anthropic-messages';

/** Ficha de modelo local GGUF alojado por 1wise · Excalibur (`ask-jeeves.pro` v0.1.7). */
export interface ModeloLocalExcalibur {
  id: string;
  family: string;
  short_name: string;
  name: string;
  quantization: string;
  gguf_file: string;
  file_url: string | null;
  license: string | null;
  sha256: string | null;
  disk_gb: number | null;
  ram_gb: number[] | null;
  status: string;
  status_source: string;
}

/** Ficha de familia de API de origen del catálogo `ask-jeeves.pro` v0.1.7. */
export interface ProveedorApiOrigen {
  id: string;
  name: string;
  provider: string;
  protocol: ProtocoloProveedorIa;
  catalog_url: string;
  api_base_url: string;
  default_model: string;
  available_models?: string[];
  api_key_env_var: string;
  active: boolean;
  own_key_only: boolean;
  configured?: boolean;
}

/** Lenguajes soportados para snippets directos de cliente (sin clave en el navegador AUX). */
export type LenguajeSnippetCliente = 'curl' | 'html' | 'php' | 'java';

/** Política de servicio del catálogo de modelos (`ask-jeeves.pro` v0.1.7). */
export interface PoliticaServicioModelos {
  offered_by_project: 'local_only' | string;
  project_funds_external_api: boolean;
  project_key_allowed_for_origin_api: boolean;
  origin_api_opt_in_required: boolean;
  origin_api_key_owner: string;
  origin_api_execution_modes: string[];
  client_curl_builder_enabled: boolean;
  client_snippet_languages?: string[];
  client_response_import_enabled: boolean;
  browser_key_input_enabled: boolean;
  applies_to_projects: string[];
}

/** Paquete devuelto por `POST /api/ai/client-request` para ejecutar desde cliente (`curl` / HTML / PHP / Java). */
export interface SolicitudCurlClienteRespuesta {
  profile: PerfilModeloAskJeeves;
  family_id: string;
  provider_label: string;
  protocol: ProtocoloProveedorIa | 'excalibur-local';
  model: string;
  mode: ModoMotorIa;
  endpoint_url: string;
  env_var: string;
  candidates_considered: number;
  catalog_total: number;
  curl_command: string;
  snippets?: Record<LenguajeSnippetCliente, string>;
  system_prompt?: string;
  catalog_context?: string;
}

/** Respuesta estructurada de `GET /api/ai/models` (sin exponer secretos). */
export interface CatalogoModelosRespuesta {
  version: string;
  source_url: string;
  updated_at: string;
  default_profile: PerfilModeloAskJeeves;
  default_local_model_id: string;
  default_api_family_id: string;
  context_window_tokens: number;
  min_context_tokens: number;
  max_context_tokens_cap: number;
  min_output_tokens: number;
  default_max_output_tokens: number;
  max_output_tokens_cap: number;
  default_temperature?: number;
  min_temperature?: number;
  max_temperature?: number;
  default_top_p?: number;
  min_top_p?: number;
  max_top_p?: number;
  max_custom_instruction_chars?: number;
  reference_ram_gb: number;
  auto_engine_switch: boolean;
  service_policy: PoliticaServicioModelos;
  local_gateway: {
    url: string;
    env_var: string;
    token_configured: boolean;
  };
  local_models: ModeloLocalExcalibur[];
  api_providers: ProveedorApiOrigen[];
}

/** Recomendación verificada e hidratada contra el catálogo real de AUX. */
export interface RecomendacionCatalogoIa {
  entry_id: string;
  name: string;
  family: string;
  category: Exclude<CategoriaCatalogo, 'all'>;
  release: string;
  architecture: string;
  artifact_type: string;
  original_url: string;
  size_bytes: number;
  sha256: string | null;
  verified: boolean;
  reason: string;
  fit_role: string;
  crawl_action: string;
}

/** Receta iPXE estructurada y saneada producida por **iPXE Cookmaster AI**. */
export interface RecetaCocinadaIa {
  id: string;
  title: string;
  family: string;
  release: string;
  architecture: string;
  method: 'ipxe';
  boot_mode: 'kernel-initrd' | 'chain-menu';
  kernel_url: string;
  initrd_url: string;
  kernel_args: string;
  commands: string;
  notes: string;
  source_entry_id: string | null;
}

/** Filtros sugeridos por el Motor AI para saltar directamente al catálogo vivo. */
export interface FiltroSugeridoIa {
  category: CategoriaCatalogo;
  family: string;
  search_query: string;
}

/** Respuesta completa estructurada entregada por `POST /api/ai/ask`. */
export interface RespuestaMotorIa {
  profile: PerfilModeloAskJeeves;
  family_id: string;
  provider_label: string;
  model: string;
  mode: ModoMotorIa;
  catalog_version: string;
  catalog_total: number;
  candidates_considered: number;
  elapsed_ms: number;
  answer: string;
  recommendations: RecomendacionCatalogoIa[];
  cooked_recipe: RecetaCocinadaIa | null;
  suggested_filters: FiltroSugeridoIa;
}

/** Metacaracteres peligrosos prohibidos en argumentos o comandos iPXE. */
const CUSTOS_IPXE_PELIGROSO_RE = /[;&|`$<>\\\r\n]/;

/**
 * Mapa de expansión de intención ES/EN para conectar preguntas en lenguaje
 * natural con familias y herramientas reales del catálogo AUX.
 */
const SINONIMOS_CONSULTA: Record<string, string[]> = {
  rescate: ['rescue', 'systemrescue', 'clonezilla', 'rescuezilla', 'gparted', 'hiren', 'supergrub'],
  rescue: ['systemrescue', 'clonezilla', 'rescuezilla', 'gparted', 'hiren', 'shredos'],
  clonar: ['clonezilla', 'rescuezilla', 'foxclone', 'parted'],
  clonado: ['clonezilla', 'rescuezilla', 'foxclone'],
  particiones: ['gparted', 'parted', 'clonezilla', 'rescue'],
  disco: ['gparted', 'clonezilla', 'shredos', 'hdparm', 'memtest'],
  borrado: ['shredos', 'dban', 'nwipe'],
  memoria: ['memtest', 'memtest86'],
  ligero: ['alpine', 'tinycore', 'slitaz', 'puppy', 'antix', 'void', 'dietpi'],
  ligeras: ['alpine', 'tinycore', 'slitaz', 'puppy', 'antix', 'void'],
  lightweight: ['alpine', 'tinycore', 'slitaz', 'puppy', 'antix', 'void', 'dietpi'],
  minimal: ['alpine', 'aux-minimal', 'netinst', 'tinycore', 'debian', 'arch'],
  minimo: ['alpine', 'aux-minimal', 'netinst', 'tinycore', 'debian'],
  servidor: ['debian', 'ubuntu', 'almalinux', 'rocky', 'alpine', 'freebsd', 'proxmox', 'fedora'],
  server: ['debian', 'ubuntu', 'almalinux', 'rocky', 'alpine', 'freebsd', 'proxmox', 'fedora'],
  hipervisor: ['proxmox', 'xcpng', 'xcp', 'xen', 'esxi', 'virtual'],
  virtualizacion: ['proxmox', 'xcpng', 'truenas', 'alpine', 'debian'],
  router: ['openwrt', 'opnsense', 'pfsense', 'vyos', 'ipfire', 'mikrotik'],
  firewall: ['opnsense', 'pfsense', 'ipfire', 'openwrt', 'vyos'],
  nas: ['truenas', 'openmediavault', 'rockstor', 'alpine'],
  red: ['ipxe', 'netboot', 'pxe', 'openwrt', 'opnsense', 'aux-minimal'],
  pxe: ['ipxe', 'netboot', 'aux-minimal', 'netboot.xyz'],
  ipxe: ['ipxe', 'netboot', 'aux-minimal', 'menu'],
  netboot: ['ipxe', 'netboot', 'aux-minimal', 'pxe'],
  cookmaster: ['ipxe', 'netboot', 'aux-minimal', 'debian', 'alpine', 'fedora', 'arch'],
  receta: ['ipxe', 'netboot', 'aux-minimal', 'debian', 'alpine', 'clonezilla'],
  privacidad: ['tails', 'whonix', 'qubes', 'kodachi'],
  seguridad: ['kali', 'parrot', 'tails', 'blackarch', 'openbsd'],
  pentest: ['kali', 'parrot', 'blackarch', 'backbox'],
  arm: ['aarch64', 'arm64', 'rpi', 'raspberry', 'armbian', 'dietpi'],
  arm64: ['aarch64', 'arm64', 'armbian'],
  windows: ['windows', 'win11', 'win10', 'hiren', 'mediacat'],
  macos: ['macos', 'osx', 'darwin', 'opencore'],
  bsd: ['freebsd', 'openbsd', 'netbsd', 'dragonfly', 'ghostbsd', 'nomadbsd'],
  escritorio: ['ubuntu', 'fedora', 'mint', 'debian', 'opensuse', 'manjaro', 'endeavouros', 'zorin', 'pop'],
  desktop: ['ubuntu', 'fedora', 'mint', 'debian', 'opensuse', 'manjaro', 'endeavouros', 'zorin'],
  juegos: ['bazzite', 'nobara', 'cachyos', 'garuda', 'steamos'],
  gaming: ['bazzite', 'nobara', 'cachyos', 'garuda'],
  antiguo: ['antix', 'puppy', 'mx', 'slitaz', 'tinycore', 'q4os', 'bodhi', 'i386'],
  viejo: ['antix', 'puppy', 'mx', 'slitaz', 'tinycore', 'q4os', 'i386'],
};

const CATEGORIAS_VALIDAS = new Set<CategoriaCatalogo>([
  'all',
  'linux-distros',
  'rescue-tools',
  'netboot-menus',
  'servers-routers',
  'bsd-alt',
  'windows-macos',
]);

/** Normaliza texto eliminando diacríticos y caracteres no alfanuméricos para tokenizar ES/EN. */
function normalizarLemmata(texto: string): string[] {
  const limpio = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const base = limpio
    .split(/[^a-z0-9._-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const expandidos = new Set<string>(base);
  for (const token of base) {
    const extras = SINONIMOS_CONSULTA[token];
    if (extras) {
      for (const extra of extras) expandidos.add(extra);
    }
  }
  return Array.from(expandidos);
}

/**
 * Selecciona los recursos más pertinentes del catálogo real de AUX para una
 * pregunta en lenguaje natural, garantizando diversidad de familias (máx. 3 por familia).
 */
export function buscarCandidatosCatalogo(
  entradas: CatalogEntry[],
  consulta: string,
  filtroCategoria: CategoriaCatalogo = 'all',
  filtroArquitectura = 'all',
  limite = 28,
  maxPorFamilia = 3,
): CatalogEntry[] {
  const lemmata = normalizarLemmata(consulta);
  const archLimpia = filtroArquitectura.trim().toLowerCase();

  const filtradas = entradas.filter((codex) => {
    if (filtroCategoria !== 'all' && clasificarCategoriaRecurso(codex) !== filtroCategoria) {
      return false;
    }
    if (archLimpia && archLimpia !== 'all') {
      const archEntrada = codex.architecture.toLowerCase();
      if (archLimpia === 'x86_64') {
        if (!archEntrada.includes('x86_64') && !archEntrada.includes('amd64') && archEntrada !== 'multi') {
          return false;
        }
      } else if (archLimpia === 'aarch64') {
        if (!archEntrada.includes('aarch64') && !archEntrada.includes('arm64') && archEntrada !== 'multi') {
          return false;
        }
      } else if (!archEntrada.includes(archLimpia)) {
        return false;
      }
    }
    return true;
  });

  const puntuados = filtradas.map((codex) => {
    const categoria = clasificarCategoriaRecurso(codex);
    const familia = codex.family.toLowerCase();
    const id = codex.id.toLowerCase();
    const nombre = codex.name.toLowerCase();
    const pajar = `${id} ${nombre} ${familia} ${codex.release} ${codex.architecture} ${codex.kind} ${codex.artifact_type} ${categoria} ${codex.original_url}`.toLowerCase();

    let puntaje = codex.audit.verified ? 2 : 0;
    if (codex.sha256) puntaje += 1;
    if (codex.has_recipe) puntaje += 2;

    for (const token of lemmata) {
      if (familia === token) puntaje += 14;
      else if (id === token) puntaje += 16;
      else if (familia.includes(token) || id.includes(token)) puntaje += 8;
      else if (nombre.includes(token)) puntaje += 6;
      else if (pajar.includes(token)) puntaje += 3;
    }

    return { codex, puntaje };
  });

  puntuados.sort(
    (a, b) =>
      b.puntaje - a.puntaje ||
      Number(b.codex.audit.verified) - Number(a.codex.audit.verified) ||
      a.codex.id.localeCompare(b.codex.id),
  );

  // Garantiza diversidad: máximo `maxPorFamilia` entradas por familia en la primera pasada
  const topeFamilia = Math.max(1, maxPorFamilia);
  const elegidos: CatalogEntry[] = [];
  const conteoPorFamilia = new Map<string, number>();
  const sobrantes: CatalogEntry[] = [];

  for (const { codex } of puntuados) {
    if (elegidos.length >= limite) break;
    const usados = conteoPorFamilia.get(codex.family) || 0;
    if (usados < topeFamilia) {
      elegidos.push(codex);
      conteoPorFamilia.set(codex.family, usados + 1);
    } else {
      sobrantes.push(codex);
    }
  }

  for (const extra of sobrantes) {
    if (elegidos.length >= limite) break;
    elegidos.push(extra);
  }

  return elegidos;
}

/** Limpia un slug para usarlo como identificador seguro de receta iPXE. */
function normalizarSlugReceta(texto: string): string {
  const limpio = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 44);
  return limpio.length >= 3 ? limpio : 'ask-jeeves-cooked-ipxe';
}

/**
 * Valida y ensambla una receta segura generada por **iPXE Cookmaster IA**.
 * Garantiza URLs públicas (bloqueando loopback/privadas), bloquea metacaracteres
 * de shell en argumentos del kernel y construye un bloque `#!ipxe` limpio.
 */
export function sanearRecetaCookmasterIa(
  cruda: unknown,
  mapaCatalogo: Map<string, CatalogEntry>,
): RecetaCocinadaIa | null {
  if (!cruda || typeof cruda !== 'object') return null;
  const reg = cruda as Record<string, unknown>;

  const sourceIdRaw = typeof reg.source_entry_id === 'string' ? reg.source_entry_id.trim() : '';
  const codexBase = sourceIdRaw ? mapaCatalogo.get(sourceIdRaw) : undefined;

  const tituloRaw = typeof reg.title === 'string' ? reg.title.replace(/[\r\n]+/g, ' ').trim() : '';
  const familiaRaw = typeof reg.family === 'string' ? reg.family.trim().toLowerCase() : codexBase?.family || '';
  const releaseRaw = typeof reg.release === 'string' ? reg.release.trim() : codexBase?.release || 'latest';
  const archRaw = typeof reg.architecture === 'string' ? reg.architecture.trim() : codexBase?.architecture || 'x86_64';

  const kernelRaw = typeof reg.kernel_url === 'string' ? reg.kernel_url.trim() : '';
  const initrdRaw = typeof reg.initrd_url === 'string' ? reg.initrd_url.trim() : '';
  const argsRaw = typeof reg.kernel_args === 'string' ? reg.kernel_args.trim() : '';

  // Bloquea saltos de línea o metacaracteres de inyección iPXE en argumentos del kernel
  if (CUSTOS_IPXE_PELIGROSO_RE.test(argsRaw)) {
    return null;
  }

  const modoBootRaw = typeof reg.boot_mode === 'string' ? reg.boot_mode.trim().toLowerCase() : '';
  const esChainMenu =
    modoBootRaw === 'chain-menu' ||
    (!initrdRaw && (kernelRaw.endsWith('.ipxe') || (codexBase?.original_url || '').endsWith('.ipxe')));

  if (esChainMenu) {
    const urlMenu = kernelRaw || codexBase?.original_url || '';
    const vMenu = validarUrlPublicaPropuesta(urlMenu);
    if (!vMenu.ok) return null;

    const idLimpio = normalizarSlugReceta(
      typeof reg.id === 'string' && reg.id.trim() ? reg.id : `cook-${familiaRaw || 'netboot'}-ipxe`,
    );
    const titulo = tituloRaw || `iPXE Cookmaster · ${codexBase?.name || familiaRaw || 'Netboot Menu'}`;

    return {
      id: idLimpio,
      title: titulo.slice(0, 96),
      family: (familiaRaw || 'netboot').slice(0, 40),
      release: (releaseRaw || 'latest').slice(0, 40),
      architecture: (archRaw || 'x86_64').slice(0, 24),
      method: 'ipxe',
      boot_mode: 'chain-menu',
      kernel_url: urlMenu,
      initrd_url: '',
      kernel_args: '',
      commands: ['#!ipxe', `chain --autofree ${urlMenu} || shell`].join('\n'),
      notes:
        typeof reg.notes === 'string' && reg.notes.trim()
          ? reg.notes.trim().slice(0, 260)
          : 'Cooked by iPXE Cookmaster AI from verified Ask-Jeeves catalog menu provenance.',
      source_entry_id: codexBase?.id || null,
    };
  }

  const vKernel = validarUrlPublicaPropuesta(kernelRaw);
  const vInitrd = validarUrlPublicaPropuesta(initrdRaw);
  if (!vKernel.ok || !vInitrd.ok) return null;

  const nombreInitrd = initrdRaw.split('/').pop() || 'initrd.img';
  const argumentosLimpios = argsRaw || `initrd=${nombreInitrd} ip=dhcp`;
  const idLimpio = normalizarSlugReceta(
    typeof reg.id === 'string' && reg.id.trim() ? reg.id : `cook-${familiaRaw || 'linux'}-${archRaw}`,
  );
  const titulo = tituloRaw || `iPXE Cookmaster · ${familiaRaw || 'Linux'} ${releaseRaw}`;

  return {
    id: idLimpio,
    title: titulo.slice(0, 96),
    family: (familiaRaw || 'linux').slice(0, 40),
    release: (releaseRaw || 'latest').slice(0, 40),
    architecture: (archRaw || 'x86_64').slice(0, 24),
    method: 'ipxe',
    boot_mode: 'kernel-initrd',
    kernel_url: kernelRaw,
    initrd_url: initrdRaw,
    kernel_args: argumentosLimpios,
    commands: [
      '#!ipxe',
      `kernel ${kernelRaw} ${argumentosLimpios}`,
      `initrd ${initrdRaw}`,
      'boot',
    ].join('\n'),
    notes:
      typeof reg.notes === 'string' && reg.notes.trim()
        ? reg.notes.trim().slice(0, 260)
        : 'Cooked by iPXE Cookmaster AI. Requires real boot verification to attest S:8 Login.',
    source_entry_id: codexBase?.id || null,
  };
}

/** Convierte una receta cocinada por IA en un objeto `AuxRecipe` listo para `components.ipxe`. */
export function convertirRecetaIaEnAuxRecipe(receta: RecetaCocinadaIa): AuxRecipe {
  return {
    id: receta.id,
    title: receta.title,
    family: receta.family,
    release: receta.release,
    architecture: receta.architecture,
    method: 'ipxe',
    menu_ready: true,
    boot_test: 'not-tested',
    notes: receta.notes,
    commands: receta.commands,
    original_url: receta.kernel_url,
    url_verified: false,
    checked_at: new Date().toISOString(),
    custom: true,
  };
}

/**
 * Valida la respuesta estructurada de la IA y cruza cada `entry_id` contra el
 * catálogo autoritativo del servidor para impedir recomendaciones inventadas.
 */
export function sanearRecomendacionesIa(
  crudo: unknown,
  mapaCatalogo: Map<string, CatalogEntry>,
  maxRecomendaciones = 6,
): {
  answer: string;
  recommendations: RecomendacionCatalogoIa[];
  cooked_recipe: RecetaCocinadaIa | null;
  suggested_filters: FiltroSugeridoIa;
} {
  const obj = crudo && typeof crudo === 'object' ? (crudo as Record<string, unknown>) : {};
  const answer =
    typeof obj.answer === 'string' && obj.answer.trim().length > 0
      ? obj.answer.trim()
      : 'Reviewed the verified Ask-Jeeves / AUX catalog entries matching your criteria.';

  const listaCruda = Array.isArray(obj.recommendations) ? obj.recommendations : [];
  const vistos = new Set<string>();
  const recommendations: RecomendacionCatalogoIa[] = [];
  const topeRecomendaciones = Math.max(1, maxRecomendaciones);

  for (const item of listaCruda) {
    if (!item || typeof item !== 'object') continue;
    const reg = item as Record<string, unknown>;
    const entryId = typeof reg.entry_id === 'string' ? reg.entry_id.trim() : '';
    if (!entryId || vistos.has(entryId)) continue;

    const codex = mapaCatalogo.get(entryId);
    if (!codex) continue; // Descarta cualquier ID que no exista en el catálogo real

    vistos.add(entryId);
    recommendations.push({
      entry_id: codex.id,
      name: codex.name,
      family: codex.family,
      category: clasificarCategoriaRecurso(codex),
      release: codex.release || 'latest',
      architecture: codex.architecture || 'x86_64',
      artifact_type: codex.artifact_type || 'iso',
      original_url: codex.original_url,
      size_bytes: codex.size_bytes,
      sha256: codex.sha256 || null,
      verified: codex.audit.verified,
      reason:
        typeof reg.reason === 'string' && reg.reason.trim()
          ? reg.reason.trim().slice(0, 320)
          : `Verified ${codex.family} (${codex.architecture}) resource from the AUX catalog.`,
      fit_role:
        typeof reg.fit_role === 'string' && reg.fit_role.trim()
          ? reg.fit_role.trim().slice(0, 80)
          : codex.kind || 'Catalog Match',
      crawl_action:
        typeof reg.crawl_action === 'string' && reg.crawl_action.trim()
          ? reg.crawl_action.trim().slice(0, 140)
          : 'Run C:2 crawl to check live upstream availability and sibling variants.',
    });

    if (recommendations.length >= topeRecomendaciones) break;
  }

  const cooked_recipe = sanearRecetaCookmasterIa(obj.cooked_recipe, mapaCatalogo);

  const filtrosCrudos =
    obj.suggested_filters && typeof obj.suggested_filters === 'object'
      ? (obj.suggested_filters as Record<string, unknown>)
      : {};
  const categoriaRaw =
    typeof filtrosCrudos.category === 'string'
      ? (filtrosCrudos.category.trim().toLowerCase() as CategoriaCatalogo)
      : 'all';
  const category: CategoriaCatalogo = CATEGORIAS_VALIDAS.has(categoriaRaw) ? categoriaRaw : 'all';
  const family =
    typeof filtrosCrudos.family === 'string' && filtrosCrudos.family.trim().length > 0
      ? filtrosCrudos.family.trim().toLowerCase().slice(0, 60)
      : 'all';
  const search_query =
    typeof filtrosCrudos.search_query === 'string'
      ? filtrosCrudos.search_query.trim().slice(0, 100)
      : '';

  return {
    answer,
    recommendations,
    cooked_recipe,
    suggested_filters: { category, family, search_query },
  };
}

/**
 * Extrae un objeto JSON desde la salida textual de modelos locales GGUF o APIs
 * externas (tolerando etiquetas `<think>...</think>` y bloques ```json).
 * Si el modelo devuelve texto plano sin JSON válido, lo envuelve de forma segura
 * en el campo `answer` para que la respuesta siga siendo útil y validada.
 */
export function extraerJsonDeTextoIa(textoCrudo: string): Record<string, unknown> {
  const sinPensamiento = textoCrudo
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  const intentos: string[] = [sinPensamiento];
  const bloqueMarkdown = sinPensamiento.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (bloqueMarkdown?.[1]) {
    intentos.unshift(bloqueMarkdown[1].trim());
  }

  const primerCorchete = sinPensamiento.indexOf('{');
  const ultimoCorchete = sinPensamiento.lastIndexOf('}');
  if (primerCorchete !== -1 && ultimoCorchete > primerCorchete) {
    intentos.push(sinPensamiento.slice(primerCorchete, ultimoCorchete + 1));
  }

  for (const candidato of intentos) {
    if (!candidato) continue;
    try {
      const parsed = JSON.parse(candidato) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Intenta la siguiente variante
    }
  }

  return {
    answer: sinPensamiento || 'No structured JSON returned by model.',
    recommendations: [],
    suggested_filters: { category: 'all', family: 'all', search_query: '' },
  };
}

/**
 * Escapa de forma segura un cuerpo JSON para incrustarlo dentro de comillas
 * simples POSIX en un comando `curl` de cliente (`'` -> `'\''`).
 */
function escaparComillaSimplePosix(texto: string): string {
  return texto.replace(/'/g, "'\\''");
}

/**
 * Construye un comando `curl` listo para ejecutar desde el terminal del cliente
 * sin exponer ni enviar claves API al navegador ni al servidor de 1wise.
 * Soporta los 3 protocolos Origin API (`openai-compatible`, `anthropic-messages`,
 * `gemini-interactions`) y el perfil local 1wise (`aux.ask-jeeves.pro/api/ai/ask`).
 */
export function construirComandoCurlCliente(opciones: {
  profile: PerfilModeloAskJeeves;
  mode: ModoMotorIa;
  query: string;
  category: CategoriaCatalogo;
  architecture: string;
  model: string;
  maxOutputTokens: number;
  temperature?: number;
  topP?: number;
  customInstruction?: string;
  systemInstruction: string;
  inputJson: string;
  publicOrigin: string;
  anthropicApiVersion: string;
  geminiRestPathTemplate: string;
  provider?: ProveedorApiOrigen;
}): { endpointUrl: string; envVar: string; curlCommand: string } {
  const temperatura =
    typeof opciones.temperature === 'number' && Number.isFinite(opciones.temperature)
      ? Number(opciones.temperature.toFixed(2))
      : undefined;
  const topP =
    typeof opciones.topP === 'number' && Number.isFinite(opciones.topP)
      ? Number(opciones.topP.toFixed(2))
      : undefined;
  const directivaExtra = opciones.customInstruction?.trim();
  const sistemaEfectivo = directivaExtra
    ? `${opciones.systemInstruction}\n\nOperator fine-tuning directives:\n${directivaExtra}`
    : opciones.systemInstruction;

  if (opciones.profile === 'local' || !opciones.provider) {
    const origen = opciones.publicOrigin.replace(/\/+$/, '');
    const endpointUrl = `${origen}/api/ai/ask`;
    const cuerpoLocal = JSON.stringify(
      {
        profile: 'local',
        model_id: opciones.model,
        mode: opciones.mode,
        category: opciones.category,
        architecture: opciones.architecture,
        max_output_tokens: opciones.maxOutputTokens,
        ...(temperatura !== undefined ? { temperature: temperatura } : {}),
        ...(topP !== undefined ? { top_p: topP } : {}),
        ...(directivaExtra ? { custom_instruction: directivaExtra } : {}),
        query: opciones.query,
      },
      null,
      2,
    );
    const curlCommand = [
      `curl -sS --fail-with-body --max-time 730 --user "$JEEVES_USER" -X POST '${endpointUrl}' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  --data-raw '${escaparComillaSimplePosix(cuerpoLocal)}'`,
    ].join('\n');
    return { endpointUrl, envVar: 'JEEVES_USER', curlCommand };
  }

  const prov = opciones.provider;
  const envVar = prov.api_key_env_var;

  if (prov.protocol === 'anthropic-messages') {
    const cuerpoAnth = JSON.stringify(
      {
        model: opciones.model,
        max_tokens: opciones.maxOutputTokens,
        ...(temperatura !== undefined ? { temperature: Math.min(1, temperatura) } : {}),
        ...(topP !== undefined ? { top_p: topP } : {}),
        system: sistemaEfectivo,
        messages: [{ role: 'user', content: opciones.inputJson }],
      },
      null,
      2,
    );
    const curlCommand = [
      `export ${envVar}="INSERT API KEY"`,
      `curl -sS -X POST '${prov.api_base_url}' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  -H "x-api-key: \${${envVar}}" \\`,
      `  -H 'anthropic-version: ${opciones.anthropicApiVersion}' \\`,
      `  --data-raw '${escaparComillaSimplePosix(cuerpoAnth)}'`,
    ].join('\n');
    return { endpointUrl: prov.api_base_url, envVar, curlCommand };
  }

  if (prov.protocol === 'gemini-interactions') {
    const base = prov.api_base_url.replace(/\/+$/, '');
    const ruta = opciones.geminiRestPathTemplate.replace(
      '{model}',
      encodeURIComponent(opciones.model),
    );
    const endpointUrl = `${base}${ruta}`;
    const cuerpoGem = JSON.stringify(
      {
        systemInstruction: { parts: [{ text: sistemaEfectivo }] },
        contents: [{ role: 'user', parts: [{ text: opciones.inputJson }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: opciones.maxOutputTokens,
          ...(temperatura !== undefined ? { temperature: temperatura } : {}),
          ...(topP !== undefined ? { topP } : {}),
        },
      },
      null,
      2,
    );
    const curlCommand = [
      `export ${envVar}="INSERT API KEY"`,
      `curl -sS -X POST '${endpointUrl}' \\`,
      `  -H 'Content-Type: application/json' \\`,
      `  -H "x-goog-api-key: \${${envVar}}" \\`,
      `  --data-raw '${escaparComillaSimplePosix(cuerpoGem)}'`,
    ].join('\n');
    return { endpointUrl, envVar, curlCommand };
  }

  // OpenAI-compatible: GPT (OpenAI), Grok (xAI), Mistral, DeepSeek, Qwen (Alibaba Cloud)
  const cuerpoOai = JSON.stringify(
    {
      model: opciones.model,
      max_tokens: opciones.maxOutputTokens,
      ...(temperatura !== undefined ? { temperature: temperatura } : {}),
      ...(topP !== undefined ? { top_p: topP } : {}),
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sistemaEfectivo },
        { role: 'user', content: opciones.inputJson },
      ],
    },
    null,
    2,
  );
  const curlCommand = [
    `export ${envVar}="INSERT API KEY"`,
    `curl -sS -X POST '${prov.api_base_url}' \\`,
    `  -H 'Content-Type: application/json' \\`,
    `  -H "Authorization: Bearer \${${envVar}}" \\`,
    `  --data-raw '${escaparComillaSimplePosix(cuerpoOai)}'`,
  ].join('\n');
  return { endpointUrl: prov.api_base_url, envVar, curlCommand };
}

/**
 * Construye snippets listos para usar desde el cliente en los 4 entornos:
 * `curl` (shell), `html` (HTML + JavaScript fetch), `php` (PHP cURL) y
 * `java` (Java 11+ HttpClient). Respeta los 3 protocolos Origin API y el perfil local.
 */
export function construirSnippetsCliente(opciones: {
  profile: PerfilModeloAskJeeves;
  mode: ModoMotorIa;
  query: string;
  category: CategoriaCatalogo;
  architecture: string;
  model: string;
  maxOutputTokens: number;
  temperature?: number;
  topP?: number;
  customInstruction?: string;
  systemInstruction: string;
  inputJson: string;
  publicOrigin: string;
  anthropicApiVersion: string;
  geminiRestPathTemplate: string;
  provider?: ProveedorApiOrigen;
}): {
  endpointUrl: string;
  envVar: string;
  curlCommand: string;
  snippets: Record<LenguajeSnippetCliente, string>;
} {
  const baseCurl = construirComandoCurlCliente(opciones);
  const prov = opciones.provider;
  const esLocal = opciones.profile === 'local' || !prov;
  const endpointUrl = baseCurl.endpointUrl;
  const envVar = baseCurl.envVar;
  const temperatura =
    typeof opciones.temperature === 'number' && Number.isFinite(opciones.temperature)
      ? Number(opciones.temperature.toFixed(2))
      : undefined;
  const topP =
    typeof opciones.topP === 'number' && Number.isFinite(opciones.topP)
      ? Number(opciones.topP.toFixed(2))
      : undefined;
  const directivaExtra = opciones.customInstruction?.trim();
  const sistemaEfectivo = directivaExtra
    ? `${opciones.systemInstruction}\n\nOperator fine-tuning directives:\n${directivaExtra}`
    : opciones.systemInstruction;

  let cuerpoObjeto: Record<string, unknown>;
  let cabecerasHtml: string[];
  let cabecerasPhp: string[];
  let cabecerasJava: string[];

  if (esLocal) {
    cuerpoObjeto = {
      profile: 'local',
      model_id: opciones.model,
      mode: opciones.mode,
      category: opciones.category,
      architecture: opciones.architecture,
      max_output_tokens: opciones.maxOutputTokens,
      ...(temperatura !== undefined ? { temperature: temperatura } : {}),
      ...(topP !== undefined ? { top_p: topP } : {}),
      ...(directivaExtra ? { custom_instruction: directivaExtra } : {}),
      query: opciones.query,
    };
    cabecerasHtml = [`'Content-Type': 'application/json'`];
    cabecerasPhp = [`'Content-Type: application/json'`];
    cabecerasJava = [
      `.header("Content-Type", "application/json")`,
      `.header("Authorization", "Basic " + java.util.Base64.getEncoder().encodeToString((usr + ":" + clave).getBytes(java.nio.charset.StandardCharsets.UTF_8)))`,
    ];
  } else if (prov.protocol === 'anthropic-messages') {
    cuerpoObjeto = {
      model: opciones.model,
      max_tokens: opciones.maxOutputTokens,
      ...(temperatura !== undefined ? { temperature: Math.min(1, temperatura) } : {}),
      ...(topP !== undefined ? { top_p: topP } : {}),
      system: sistemaEfectivo,
      messages: [{ role: 'user', content: opciones.inputJson }],
    };
    cabecerasHtml = [
      `'Content-Type': 'application/json'`,
      `'x-api-key': apiKey`,
      `'anthropic-version': '${opciones.anthropicApiVersion}'`,
    ];
    cabecerasPhp = [
      `'Content-Type: application/json'`,
      `'x-api-key: ' . $apiKey`,
      `'anthropic-version: ${opciones.anthropicApiVersion}'`,
    ];
    cabecerasJava = [
      `.header("Content-Type", "application/json")`,
      `.header("x-api-key", apiKey)`,
      `.header("anthropic-version", "${opciones.anthropicApiVersion}")`,
    ];
  } else if (prov.protocol === 'gemini-interactions') {
    cuerpoObjeto = {
      systemInstruction: { parts: [{ text: sistemaEfectivo }] },
      contents: [{ role: 'user', parts: [{ text: opciones.inputJson }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: opciones.maxOutputTokens,
        ...(temperatura !== undefined ? { temperature: temperatura } : {}),
        ...(topP !== undefined ? { topP } : {}),
      },
    };
    cabecerasHtml = [`'Content-Type': 'application/json'`, `'x-goog-api-key': apiKey`];
    cabecerasPhp = [`'Content-Type: application/json'`, `'x-goog-api-key: ' . $apiKey`];
    cabecerasJava = [
      `.header("Content-Type", "application/json")`,
      `.header("x-goog-api-key", apiKey)`,
    ];
  } else {
    cuerpoObjeto = {
      model: opciones.model,
      max_tokens: opciones.maxOutputTokens,
      ...(temperatura !== undefined ? { temperature: temperatura } : {}),
      ...(topP !== undefined ? { top_p: topP } : {}),
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sistemaEfectivo },
        { role: 'user', content: opciones.inputJson },
      ],
    };
    cabecerasHtml = [`'Content-Type': 'application/json'`, `'Authorization': 'Bearer ' + apiKey`];
    cabecerasPhp = [`'Content-Type: application/json'`, `'Authorization: Bearer ' . $apiKey`];
    cabecerasJava = [
      `.header("Content-Type", "application/json")`,
      `.header("Authorization", "Bearer " + apiKey)`,
    ];
  }

  const cuerpoJson = JSON.stringify(cuerpoObjeto, null, 2);
  const cuerpoJsonHtmlSeguro = cuerpoJson.replace(/<\/script/gi, '<\\/script');
  const cuerpoJsonJava = JSON.stringify(JSON.stringify(cuerpoObjeto));
  const etiquetaProveedor = esLocal
    ? '1wise · Excalibur'
    : `${prov.name} · ${prov.provider}`;
  const consultaEscapadaHtml = opciones.query
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const protocoloCliente = esLocal ? 'excalibur-local' : prov.protocol;

  const snippetHtml = [
    `<!DOCTYPE html>`,
    `<html lang="en">`,
    `<head>`,
    `  <meta charset="UTF-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `  <title>Ask-Jeeves Crawler v${PHAROS_ASK_JEEVES.version} — ${etiquetaProveedor} (${opciones.model})</title>`,
    `  <style>`,
    `    body { font-family: system-ui, -apple-system, sans-serif; background: #FAFBF9; color: #17261F; margin: 0; padding: 24px; }`,
    `    main { max-width: 860px; margin: 0 auto; background: #fff; border: 1px solid #D7DFD8; border-radius: 10px; padding: 24px; }`,
    `    h1 { font-size: 18px; margin: 0 0 6px; }`,
    `    .meta { font-family: ui-monospace, monospace; font-size: 12px; color: #28523D; margin-bottom: 16px; }`,
    `    textarea { width: 100%; box-sizing: border-box; font-family: inherit; font-size: 14px; padding: 10px; border: 1px solid #C6D1C8; border-radius: 6px; }`,
    `    .bar { display: flex; gap: 8px; margin: 12px 0; align-items: center; flex-wrap: wrap; }`,
    `    button { background: #28523D; color: #fff; border: 0; border-radius: 6px; padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }`,
    `    button.sec { background: #fff; color: #28523D; border: 1px solid #C6D1C8; }`,
    `    pre { background: #0B1710; color: #D8F3DC; padding: 14px; border-radius: 8px; overflow: auto; font-size: 12px; }`,
    `    .card { border: 1px solid #E4EAE5; background: #FAFBF9; border-radius: 8px; padding: 14px; margin-top: 14px; }`,
    `    .rec { border-top: 1px solid #E4EAE5; padding: 8px 0; font-size: 13px; }`,
    `    .rec:first-child { border-top: 0; }`,
    `  </style>`,
    `</head>`,
    `<body>`,
    `  <main>`,
    `    <div class="meta">ASK-JEEVES CRAWLER v${PHAROS_ASK_JEEVES.version} · ${etiquetaProveedor} · ${opciones.model} · ${opciones.mode}</div>`,
    `    <h1>Standalone Digested Client (${etiquetaProveedor})</h1>`,
    `    <p style="font-size:13px;color:#53645B;margin:0 0 14px;">Self-contained HTML runner pre-loaded with your AUX catalog context and fine-tuned parameters. Client-paid traffic stays 100% local and private.</p>`,
    `    <textarea id="prompt" rows="3">${consultaEscapadaHtml}</textarea>`,
    `    <div class="bar">`,
    `      <button id="run-btn" type="button">Run Ask-Jeeves AI</button>`,
    `      <button id="copy-ipxe-btn" type="button" class="sec" style="display:none;">Copy #!ipxe</button>`,
    `      <span id="status" style="font-size:12px;color:#53645B;"></span>`,
    `    </div>`,
    `    <section id="result" class="card" style="display:none;">`,
    `      <p id="answer" style="margin:0 0 10px;font-size:14px;line-height:1.5;"></p>`,
    `      <div id="recs"></div>`,
    `      <pre id="ipxe" style="display:none;"></pre>`,
    `      <details style="margin-top:10px;"><summary style="font-size:12px;color:#53645B;cursor:pointer;">Raw JSON</summary><pre id="raw"></pre></details>`,
    `    </section>`,
    `  </main>`,
    `  <script>`,
    ...(esLocal ? [] : [`    // Replace with your own ${envVar} locally before opening this file:`, `    const apiKey = 'INSERT API KEY';`]),
    `    const protocol = '${protocoloCliente}';`,
    `    const basePayload = ${cuerpoJsonHtmlSeguro};`,
    `    let lastIpxe = '';`,
    `    function unwrap(data) {`,
    `      if (data && data.choices && data.choices[0] && data.choices[0].message) return data.choices[0].message.content || '';`,
    `      if (data && Array.isArray(data.content)) return data.content.map((b) => b.text || '').join('\\n');`,
    `      if (data && data.candidates && data.candidates[0] && data.candidates[0].content) return (data.candidates[0].content.parts || []).map((p) => p.text || '').join('\\n');`,
    `      return typeof data === 'string' ? data : JSON.stringify(data, null, 2);`,
    `    }`,
    `    document.getElementById('copy-ipxe-btn').addEventListener('click', () => { if (lastIpxe) navigator.clipboard.writeText(lastIpxe); });`,
    `    document.getElementById('run-btn').addEventListener('click', async () => {`,
    `      const status = document.getElementById('status');`,
    `      const promptText = document.getElementById('prompt').value.trim();`,
    `      const payload = structuredClone(basePayload);`,
    `      if (protocol === 'excalibur-local' && promptText) payload.query = promptText;`,
    `      status.textContent = 'Running...';`,
    `      try {`,
    ...(esLocal ? [
      `        if (location.origin !== new URL('${endpointUrl}').origin) throw Error('Abre este HTML desde el mismo origen HTTPS del crawler. Para terminal, usa cURL.');`,
    ] : []),
    `        const res = await fetch('${endpointUrl}', {`,
    `          method: 'POST',`,
    `          headers: {`,
    ...cabecerasHtml.map((h) => `            ${h},`),
    `          },`,
    `          body: JSON.stringify(payload),`,
    `        });`,
    `        const data = await res.json();`,
    `        const text = unwrap(data);`,
    `        document.getElementById('raw').textContent = JSON.stringify(data, null, 2);`,
    `        document.getElementById('result').style.display = 'block';`,
    `        let parsed = null;`,
    `        try { parsed = JSON.parse(text.replace(/^\\s*\`\`\`json|\\s*\`\`\`\\s*$/g, '')); } catch {}`,
    `        document.getElementById('answer').textContent = (parsed && parsed.answer) ? parsed.answer : text;`,
    `        const recsEl = document.getElementById('recs');`,
    `        recsEl.innerHTML = '';`,
    `        if (parsed && Array.isArray(parsed.recommendations)) {`,
    `          parsed.recommendations.forEach((r) => {`,
    `            const row = document.createElement('div');`,
    `            row.className = 'rec';`,
    `            row.textContent = (r.entry_id || '') + ' — ' + (r.reason || '');`,
    `            recsEl.appendChild(row);`,
    `          });`,
    `        }`,
    `        const ipxeEl = document.getElementById('ipxe');`,
    `        const copyBtn = document.getElementById('copy-ipxe-btn');`,
    `        if (parsed && parsed.cooked_recipe && parsed.cooked_recipe.kernel_url) {`,
    `          lastIpxe = '#!ipxe\\nkernel ' + parsed.cooked_recipe.kernel_url + ' ' + (parsed.cooked_recipe.kernel_args || '') + (parsed.cooked_recipe.initrd_url ? '\\ninitrd ' + parsed.cooked_recipe.initrd_url : '') + '\\nboot';`,
    `          ipxeEl.textContent = lastIpxe;`,
    `          ipxeEl.style.display = 'block';`,
    `          copyBtn.style.display = 'inline-block';`,
    `        } else {`,
    `          ipxeEl.style.display = 'none';`,
    `          copyBtn.style.display = 'none';`,
    `        }`,
    `        status.textContent = res.ok ? 'Done (HTTP ' + res.status + ')' : 'Error HTTP ' + res.status;`,
    `      } catch (err) {`,
    `        status.textContent = 'Request failed: ' + err.message;`,
    `      }`,
    `    });`,
    `  </script>`,
    `</body>`,
    `</html>`,
  ].join('\n');

  const snippetPhp = [
    `<?php`,
    `// Ask-Jeeves Crawler v${PHAROS_ASK_JEEVES.version} — Cliente PHP cURL (${etiquetaProveedor} · ${opciones.model})`,
    esLocal ? `// Set JEEVES_USER and JEEVES_PASSWORD in the PHP service environment.` : `// Set ${envVar} in the PHP service environment.`,
    ...(esLocal ? [] : [`$apiKey = getenv('${envVar}') ?: 'INSERT API KEY';`]),
    `$payload = <<<'JSON'`,
    cuerpoJson,
    `JSON;`,
    ``,
    `function runAskJeevesCurl(string $payload, string $apiKey): array {`,
    `  $ch = curl_init('${endpointUrl}');`,
    `  curl_setopt_array($ch, [`,
    `    CURLOPT_POST => true,`,
    `    CURLOPT_RETURNTRANSFER => true,`,
    `    CURLOPT_TIMEOUT => ${esLocal ? 730 : 45},`,
    ...(esLocal ? [
      `    CURLOPT_HTTPAUTH => CURLAUTH_BASIC,`,
      `    CURLOPT_USERPWD => getenv('JEEVES_USER') . ':' . getenv('JEEVES_PASSWORD'),`,
    ] : []),
    `    CURLOPT_HTTPHEADER => [`,
    ...cabecerasPhp.map((h) => `      ${h},`),
    `    ],`,
    `    CURLOPT_POSTFIELDS => $payload,`,
    `  ]);`,
    `  $body = curl_exec($ch);`,
    `  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);`,
    `  $err = curl_error($ch);`,
    `  curl_close($ch);`,
    `  return ['status' => $status, 'body' => $body ?: '', 'error' => $err];`,
    `}`,
    ``,
    `// Modo CLI: php ask-jeeves-client.php`,
    `if (PHP_SAPI === 'cli') {`,
    `  $res = runAskJeevesCurl($payload, ${esLocal ? "''" : '$apiKey'});`,
    `  echo $res['body'] !== '' ? $res['body'] : $res['error'];`,
    `  exit($res['status'] >= 200 && $res['status'] < 300 ? 0 : 1);`,
    `}`,
    ``,
    `// Modo Web (Apache / Nginx / php -S localhost:8080): ejecuta PHP cURL y muestra HTML digerido`,
    `$prompt = isset($_POST['prompt']) ? trim((string) $_POST['prompt']) : ${JSON.stringify(opciones.query)};`,
    `$result = null;`,
    `$answerText = '';`,
    `if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {`,
    `  $reqPayload = $payload;`,
    `  if ($prompt !== '') {`,
    `    $decoded = json_decode($payload, true);`,
    `    if (is_array($decoded)) {`,
    `      if (isset($decoded['query'])) { $decoded['query'] = $prompt; }`,
    `      $reqPayload = json_encode($decoded, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);`,
    `    }`,
    `  }`,
    `  $result = runAskJeevesCurl($reqPayload, ${esLocal ? "''" : '$apiKey'});`,
    `  $json = json_decode($result['body'], true);`,
    `  if (is_array($json)) {`,
    `    if (isset($json['choices'][0]['message']['content'])) { $answerText = (string) $json['choices'][0]['message']['content']; }`,
    `    elseif (isset($json['content'][0]['text'])) { $answerText = (string) $json['content'][0]['text']; }`,
    `    elseif (isset($json['candidates'][0]['content']['parts'][0]['text'])) { $answerText = (string) $json['candidates'][0]['content']['parts'][0]['text']; }`,
    `    else { $answerText = $result['body']; }`,
    `  } else {`,
    `    $answerText = $result['error'] ?: $result['body'];`,
    `  }`,
    `}`,
    `?>`,
    `<!DOCTYPE html>`,
    `<html lang="es">`,
    `<head>`,
    `  <meta charset="UTF-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `  <title>Ask-Jeeves PHP cURL — ${etiquetaProveedor} (${opciones.model})</title>`,
    `  <style>`,
    `    body { font-family: system-ui, sans-serif; background: #FAFBF9; color: #17261F; margin: 0; padding: 24px; }`,
    `    main { max-width: 860px; margin: 0 auto; background: #fff; border: 1px solid #D7DFD8; border-radius: 10px; padding: 24px; }`,
    `    textarea { width: 100%; box-sizing: border-box; padding: 10px; border: 1px solid #C6D1C8; border-radius: 6px; font-family: inherit; }`,
    `    button { margin-top: 10px; background: #28523D; color: #fff; border: 0; border-radius: 6px; padding: 9px 16px; font-weight: 600; cursor: pointer; }`,
    `    pre { background: #0B1710; color: #D8F3DC; padding: 14px; border-radius: 8px; overflow: auto; font-size: 12px; white-space: pre-wrap; }`,
    `  </style>`,
    `</head>`,
    `<body>`,
    `  <main>`,
    `    <p style="font-family:monospace;font-size:12px;color:#28523D;margin:0 0 6px;">ASK-JEEVES PHP cURL · ${etiquetaProveedor} · ${opciones.model}</p>`,
    `    <h1 style="font-size:18px;margin:0 0 12px;">Cliente PHP cURL listo para ejecutar</h1>`,
    `    <form method="post">`,
    `      <textarea name="prompt" rows="3"><?= htmlspecialchars($prompt, ENT_QUOTES, 'UTF-8') ?></textarea>`,
    `      <button type="submit">Ejecutar petición PHP cURL</button>`,
    `    </form>`,
    `    <?php if ($result !== null): ?>`,
    `      <p style="font-size:12px;color:#53645B;margin-top:14px;">HTTP <?= (int) $result['status'] ?></p>`,
    `      <pre><?= htmlspecialchars($answerText, ENT_QUOTES, 'UTF-8') ?></pre>`,
    `    <?php endif; ?>`,
    `  </main>`,
    `</body>`,
    `</html>`,
  ].join('\n');

  const snippetJava = [
    `// Java 11+ HttpClient (${esLocal ? '1wise Excalibur' : `${prov.name} · ${prov.provider}`})`,
    `import java.net.URI;`,
    `import java.net.http.*;`,
    ``,
    ...(esLocal
      ? [
          `String usr = java.util.Objects.requireNonNull(System.getenv("JEEVES_USER"));`,
          `String clave = java.util.Objects.requireNonNull(System.getenv("JEEVES_PASSWORD"));`,
        ]
      : [
          `String apiKey = System.getenv("${envVar}");`,
          `if (apiKey == null || apiKey.isBlank()) apiKey = "INSERT API KEY";`,
        ]),
    `String payload = ${cuerpoJsonJava};`,
    `HttpRequest request = HttpRequest.newBuilder()`,
    `  .uri(URI.create("${endpointUrl}"))`,
    ...cabecerasJava.map((h) => `  ${h}`),
    `  .POST(HttpRequest.BodyPublishers.ofString(payload))`,
    `  .build();`,
    `HttpResponse<String> response = HttpClient.newHttpClient()`,
    `  .send(request, HttpResponse.BodyHandlers.ofString());`,
    `System.out.println(response.body());`,
  ].join('\n');

  return {
    endpointUrl,
    envVar,
    curlCommand: baseCurl.curlCommand,
    snippets: {
      curl: baseCurl.curlCommand,
      html: snippetHtml,
      php: snippetPhp,
      java: snippetJava,
    },
  };
}

/**
 * Desenvuelve la salida JSON cruda devuelta por un comando `curl` de cliente
 * frente a OpenAI/Grok/Mistral/DeepSeek/Qwen (`choices[0].message.content`),
 * Anthropic (`content[].text`), Gemini REST (`candidates[0].content.parts[].text`),
 * Excalibur (`respuesta`) o un objeto JSON directo del motor AUX.
 */
export function extraerTextoDeRespuestaProveedor(salidaCruda: string): string {
  const recortada = salidaCruda.trim();
  if (!recortada) return '';
  try {
    const parsed = JSON.parse(recortada) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      // OpenAI / Grok / Mistral / DeepSeek / Qwen
      if (Array.isArray(parsed.choices)) {
        const primer = parsed.choices[0] as { message?: { content?: unknown } } | undefined;
        if (typeof primer?.message?.content === 'string') {
          return primer.message.content;
        }
      }
      // Anthropic Messages API
      if (Array.isArray(parsed.content)) {
        const textos = (parsed.content as Array<{ type?: string; text?: string }>)
          .filter((b) => b && typeof b.text === 'string')
          .map((b) => b.text as string);
        if (textos.length > 0) return textos.join('\n');
      }
      // Google Gemini REST generateContent
      if (Array.isArray(parsed.candidates)) {
        const cand = parsed.candidates[0] as {
          content?: { parts?: Array<{ text?: string }> };
        } | undefined;
        const partes = (cand?.content?.parts || [])
          .filter((p) => p && typeof p.text === 'string')
          .map((p) => p.text as string);
        if (partes.length > 0) return partes.join('\n');
      }
      // Excalibur gateway
      if (typeof parsed.respuesta === 'string') {
        return parsed.respuesta;
      }
    }
  } catch {
    // Si no es envoltorio JSON de proveedor, se pasa tal cual al extractor JSON/texto
  }
  return recortada;
}


