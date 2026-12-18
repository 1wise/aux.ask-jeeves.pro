/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Tipos y Contratos del Dominio (SCHEMA-8 / PASCDE 24-bit)
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Define los contratos de datos estrictos compartidos entre el servidor
 *   Express de rastreo (server.ts), los motores puros (src/lib/*) y la
 *   interfaz React (src/components/*). Las claves JSON en snake_case se
 *   conservan intactas para garantizar compatibilidad binaria y documental
 *   con los artefactos oficiales de 1wise/aux.1-s.es (aux-catalog-v8,
 *   aux-status-v1, aux-boot-evidence-v1 y catalog.sources.json).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - Sección / Catálogo / Rastreador (Castellano): vistas y entidades de negocio.
 *   - Codex / Veritas / Origo / Fons (Latín): palabra de 24 bits, evidencia,
 *     procedencia y fuente oficial.
 *   - Schema / Taxis / Kryptos (Griego): esquema SCHEMA-8, prioridad y huellas.
 * ============================================================================
 */

/** Secciones principales de navegación del banco de trabajo AUX. */
export type NavSection = 'crawler' | 'workspace' | 'catalogue' | 'installer' | 'recipes' | 'systems';

/** Estados posibles de auditoría HTTP registrados en catalog.audit.json. */
export type AuditStatus =
  | 'reachable'
  | 'missing'
  | 'metadata-mismatch'
  | 'unexpected-html'
  | 'not-checked'
  | 'temporarily-unavailable'
  | 'unknown'
  | string;

/** Registro de auditoría HTTP e integridad asociado a un recurso del catálogo. */
export interface AuditRecord {
  status: AuditStatus;
  verified: boolean;
  http_status: number | null;
  checked_at: string;
  integrity: string;
  boot_test: string;
}

/**
 * Evidencia verificable de arranque real hasta el prompt de login (bit S:8).
 * Sigue estrictamente el esquema aux-boot-evidence-v1 de AUX 8.0.1.
 */
export interface BootEvidence {
  schema: 'aux-boot-evidence-v1';
  resource_id: string;
  identity: string;
  result: 'login-reached';
  recorded_at: string;
  environment: string;
  firmware: 'UEFI' | 'BIOS' | 'UEFI + Secure Boot';
  log_sha256: string;
  operator_note?: string;
}

/**
 * Entrada individual del catálogo unificado (aux-catalog-v8).
 * Separa explícitamente los nibbles editables (P, C, D, E) de las
 * observaciones de solo lectura (A, S) y su máscara de conocimiento.
 */
export interface CatalogEntry {
  parent_entry_id?: string;
  ia_proposal_owner?: string;
  ia_proposal_bit?: boolean;
  preset?: string;
  id: string;
  name: string;
  family: string;
  release: string;
  architecture: string;
  kind: string;
  download_class: 'light' | 'heavy' | string;
  artifact_type: string;
  original_url: string;
  source_index: string;
  sha256: string;
  checksum_source: string;
  size_bytes: number;
  /** Nibble P de prioridad (1 dígito hexadecimal 0..F, bits 23–20). */
  priority: string;
  /** Nibbles CDE de política editable (3 dígitos hexadecimales, bits 11–0). */
  policy: string;
  /** Nibble A de disponibilidad observada (0..15, bits 19–16). */
  availability: number;
  /** Nibble S de estado observado (0..15, bits 15–12). */
  state: number;
  /** Máscara de conocimiento de observaciones A/S (bits 19–12). */
  known_mask: number;
  identity: string;
  has_recipe: boolean;
  audit: AuditRecord;
  boot_evidence?: BootEvidence;
}

/** Preajuste rápido de política CDE de 12 bits (por ejemplo E15, E16, E04, E1C). */
export interface PolicyPreset {
  id: string;
  name: string;
  policy: string;
  description: string;
}

/** Nodo espejo de distribución o portal auxiliar (Excalibur / Bastion). */
export interface MirrorNode {
  id: string;
  url: string;
  downloads: string;
  inventory_status: string;
  description: string;
}

/** Componente binario (kernel / initrd) perteneciente a una receta netboot. */
export interface RecipeComponent {
  original_url: string;
  filename: string;
  sha256: string | null;
  size_bytes: number;
  http_status: number;
  checked_at: string;
  http_verified: boolean;
}

/** Receta estructurada de arranque iPXE o recuperación chroot. */
export interface AuxRecipe {
  id: string;
  title: string;
  family: string;
  release: string;
  architecture: string;
  method: 'ipxe' | 'chroot';
  menu_ready: boolean;
  boot_test: string;
  notes: string;
  commands?: string;
  original_url?: string;
  procedure_url?: string;
  components?: RecipeComponent[];
  url_verified?: boolean;
  checked_at?: string;
  custom?: boolean;
}

/** Paquete completo de catálogo semilla cargado por la aplicación. */
export interface CatalogBundle {
  version: string;
  updated_at: string;
  audit_summary: {
    total: number;
    verified: number;
    needs_review: number;
    checked: number;
    not_checked: number;
  };
  audit_checked_at: string;
  audit_cadence: string;
  policies: PolicyPreset[];
  mirrors: MirrorNode[];
  recipes: AuxRecipe[];
  entries: CatalogEntry[];
  /** Metadatos de la última propuesta semanal de Avatar fusionada en el catálogo. */
  weekly_proposal?: WeeklyProposalSummary;
}

/** Formatos de adaptador soportados por el rastreador oficial AUX 8.0.1. */
export type CrawlerFormat =
  | 'artifact-html'
  | 'html-walk'
  | 'fixed'
  | 'fedora-artifacts'
  | 'arch-releases'
  | 'gentoo-latest'
  | 'checksum-index'
  | 'github-assets'
  | 'artifact-rss'
  | 'alpine-releases'
  | 'nixos-channel'
  | 'publisher-metalink'
  | string;

/** Definición de una fuente oficial de descarga (download_sources). */
export interface DownloadSource {
  id: string;
  url: string;
  format: CrawlerFormat;
  allowed_hosts: string[];
  checksums_url?: string;
  directory_pattern?: string;
  subdirectory?: string;
  pattern?: string;
  filename_pattern?: string;
  artifact_base?: string;
  artifact_template?: string;
  artifact_url?: string;
  checksum_suffix?: string;
  release?: string;
  mirror_redirect_origins?: string[];
  artifacts?: Array<{ original_url: string; release?: string; sha256?: string }>;
  defaults?: {
    family?: string;
    architecture?: string;
    kind?: string;
    download_class?: string;
  };
}

/** Definición de una ranura de emparejamiento por expresión regular (download_slots). */
export interface DownloadSlot {
  id: string;
  source_id: string;
  filename_pattern?: string;
  pattern?: string;
  family: string;
  architecture: string;
  kind: string;
  download_class: string;
  channel?: string;
  release?: string;
  label?: string;
}

/** Conjunto serializado de fuentes, ranuras y reglas del rastreador. */
export interface CrawlerBundle {
  version: string;
  sources: Array<Record<string, unknown>>;
  download_sources: DownloadSource[];
  download_slots: DownloadSlot[];
  sync_rules: Record<string, unknown>;
}

/** Nivel de profundidad del rastreador codificado en los bits C:9–8 (0..3). */
export type CrawlerLevel = 0 | 1 | 2 | 3;

/** Paso individual en la traza HTTP auditable de una ejecución de rastreo. */
export interface CrawlTraceStep {
  step: string;
  url: string;
  method: 'DRY-RUN' | 'HEAD' | 'GET' | 'RANGE';
  http_status: number | null;
  final_url?: string;
  content_type?: string;
  elapsed_ms: number;
  status: 'ok' | 'skipped' | 'warning' | 'error';
  detail: string;
}

/** Artefacto concreto resuelto tras aplicar el adaptador y las ranuras regex. */
export interface ResolvedArtifact {
  slot_id: string | null;
  slot_label?: string;
  family: string;
  architecture: string;
  filename: string;
  release: string;
  original_url: string;
  sha256: string | null;
  checksum_source: string | null;
  size_bytes: number | null;
  http_verified?: boolean;
  http_status?: number | null;
  http_elapsed_ms?: number;
}

/** Resultado completo de la ejecución del rastreador para una fuente concreta. */
export interface CrawlRunResult {
  source_id: string;
  format: CrawlerFormat;
  level: CrawlerLevel;
  started_at: string;
  elapsed_ms: number;
  status: 'ok' | 'dry-run' | 'partial' | 'error';
  summary: string;
  error?: string;
  trace: CrawlTraceStep[];
  artifacts: ResolvedArtifact[];
  matched_slots: number;
  total_slots: number;
}

/** Resultado estructurado de verificación de una URL candidata (catalog_repair). */
export interface CandidateProbeResult {
  ok: boolean;
  url: string;
  final_url?: string;
  matched_slot_id: string | null;
  matched_source_id: string | null;
  extracted_release: string | null;
  http_status: number | null;
  content_type?: string;
  size_bytes: number | null;
  etag?: string | null;
  elapsed_ms: number;
  status: string;
  error?: string;
}

/** Clasificación semántica de una variante descubierta al rastrear un recurso del catálogo. */
export type VariantKind =
  | 'newer-release'
  | 'arch-variant'
  | 'edition-variant'
  | 'netboot-component'
  | 'checksum-manifest'
  | 'sibling-artifact';

/** Variante hermana descubierta en el índice upstream de un recurso del catálogo. */
export interface DiscoveredVariant {
  id: string;
  parent_entry_id: string;
  filename: string;
  original_url: string;
  source_index: string;
  kind: VariantKind;
  architecture: string;
  edition: string;
  release: string;
  artifact_type: string;
  sha256: string | null;
  size_bytes: number | null;
  already_in_catalog: boolean;
  http_verified?: boolean;
  http_status?: number | null;
}

/** Resultado individual de rastreo sobre una entrada de las 367+ del catálogo completo. */
export interface CatalogSweepItemResult {
  entry_id: string;
  name: string;
  family: string;
  architecture: string;
  level: CrawlerLevel;
  started_at: string;
  elapsed_ms: number;
  status: 'reachable' | 'dry-run' | 'missing' | 'unexpected-html' | 'error';
  http_status: number | null;
  final_url?: string;
  content_type?: string;
  size_bytes: number | null;
  index_url?: string | null;
  index_links_scanned: number;
  index_warning?: string;
  checksums_found: number;
  discovered_sha256: string | null;
  variants: DiscoveredVariant[];
  new_variants_count: number;
  summary: string;
  error?: string;
}

/** Respuesta agrupada del endpoint de barrido masivo del catálogo (`POST /api/crawler/catalog-sweep`). */
export interface CatalogSweepResponse {
  version: string;
  results: CatalogSweepItemResult[];
}

/** Grupo nativo de paquetes (Debian tasksel, Fedora comps, Alpine apk). */
export interface SoftwareGroup {
  id: string;
  label: string;
  description: string;
  section: string;
  visible: boolean;
  parents: string[];
  packages: string[];
}

/** Entorno base seleccionable para perfiles de instalación Fedora. */
export interface SoftwareEnvironment {
  id: string;
  label: string;
  description: string;
  default: string[];
}

/** Catálogo nativo de software de una distribución soportada por AUX. */
export interface SoftwareCatalog {
  distribution: 'alpine' | 'debian' | 'fedora';
  release: string;
  architecture: string;
  retrieved_at: string;
  tasksel_version: string;
  environments: SoftwareEnvironment[];
  groups: SoftwareGroup[];
}

/** Modalidad de destino para la generación de perfiles de instalación. */
export type InstallMode = 'iso' | 'root' | 'existing';

/** Identidad explícita del equipo objetivo (sin contraseñas embebidas). */
export interface TargetIdentity {
  hostname: string;
  locale: string;
  timezone: string;
  user: string;
}

/** Selección completa de distribución, paquetes e identidad del instalador. */
export interface InstallerSelection {
  distribution: 'alpine' | 'debian' | 'fedora';
  mode: InstallMode;
  root: string;
  iso: string;
  output: string;
  iso_sha256: string;
  environment: string;
  groups: string[];
  roles: string[];
  identity: TargetIdentity;
}

/** Cambio individual detectado al fusionar una propuesta semanal `aux-catalog-v8`. */
export interface WeeklyProposalUpdateItem {
  id: string;
  name: string;
  family: string;
  previous_release: string;
  next_release: string;
  url_changed: boolean;
  sha_updated: boolean;
  size_updated: boolean;
  recipe_updated: boolean;
  size_bytes: number;
  sha256: string;
}

/** Nueva entrada verificada añadida al catálogo desde una propuesta semanal. */
export interface WeeklyProposalAddedItem {
  id: string;
  name: string;
  family: string;
  release: string;
  architecture: string;
  size_bytes: number;
  sha256: string;
  http_verified: boolean;
  source_sweep?: string;
}

/** Entrada descartada de una propuesta por incumplir validaciones de esquema o URL pública. */
export interface WeeklyProposalSkippedItem {
  id: string;
  reason: string;
}

/** Resumen persistible de la propuesta semanal activa en `catalog.json`. */
export interface WeeklyProposalSummary {
  source_version?: string;
  schema: string;
  version: string;
  timestamp: string;
  updated_at: string;
  author: string;
  note: string;
  proposal_entries_count: number;
  updated_count: number;
  added_count: number;
  deduped_count: number;
  skipped_count: number;
  preserved_existing_count: number;
  highlights: WeeklyProposalUpdateItem[];
}

/** Resultado completo en memoria tras validar y previsualizar/fusionar una propuesta semanal. */
export interface WeeklyProposalMergeResult {
  summary: WeeklyProposalSummary;
  merged_entries: CatalogEntry[];
  merged_recipes: AuxRecipe[];
  updated: WeeklyProposalUpdateItem[];
  added: WeeklyProposalAddedItem[];
  skipped: WeeklyProposalSkippedItem[];
  deduped_ids: string[];
  unchanged_count: number;
  total_families: number;
}

