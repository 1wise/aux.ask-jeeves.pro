/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 · PANEL GENERAL DEL ESPACIO DE TRABAJO (WORKSPACE)
 * ============================================================================
 * Timestamp: 2026-12-18
 * Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Resumen ejecutivo de toda la suite AUX: métricas globales del catálogo,
 *   acceso directo al Estudio de Rastreo en vivo y a los 4 módulos auxiliares,
 *   ciclo de replicación en cinco fases (separando planificación en seco de
 *   `--apply`), nodos espejo y salto rápido a recursos destacados.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - gradusCicli      (lat. fases del ciclo) : las 5 fases de replicación AUX
 *   - pharos           (gr. φάρος, resumen)   : contadores globales verificados
 *   - generaDestacados (lat. familias clave)  : familias principales de salto rápido
 *   - speculum         (lat. espejo)          : nodo espejo / portal AUX
 *   - codex            (lat. entrada)         : recurso individual del catálogo
 * ============================================================================
 */

import { ArrowRight, ExternalLink, Layers, HardDrive, Network, Radar, Terminal } from 'lucide-react';
import type { AuxRecipe, CatalogEntry, MirrorNode, NavSection } from '../types/aux';
import { formatBytes } from '../lib/policy24';

/** Propiedades de la vista Workspace (contrato público estable). */
interface WorkspaceViewProps {
  version: string;
  updatedAt: string;
  auditCheckedAt: string;
  auditCadence: string;
  entries: CatalogEntry[];
  recipes: AuxRecipe[];
  mirrors: MirrorNode[];
  modifiedCount: number;
  onNavigate: (section: NavSection) => void;
  onSelectResource: (id: string) => void;
}

/** Ciclo oficial AUX en cinco fases: planifica en seco antes de ejecutar `--apply`. */
const GRADUS_CICLI = [
  {
    fase: '01',
    titulo: 'Crawl & Policy',
    comando: './aux catalog --interactive',
    detalle: 'Crawl all catalog resources and 46 upstream sources, merge Avatar weekly proposals, discover sibling variants, and define editable P priority & CDE policy bits.',
  },
  {
    fase: '02',
    titulo: 'Acquire to Cache',
    comando: './aux download --resource <ID> --apply',
    detalle: 'Verify upstream checksums and isolate same-named artifacts by identity.',
  },
  {
    fase: '03',
    titulo: 'Deploy Pools',
    comando: './aux deploy --resource <ID> --apply',
    detalle: 'Stage independently to RAM netboot, persistent SSD, or Bastion mirror.',
  },
  {
    fase: '04',
    titulo: 'Observe Status',
    comando: './aux checkstatus --hash',
    detalle: 'Generate aux-status-v1 snapshot; boot login requires explicit attestation.',
  },
  {
    fase: '05',
    titulo: 'Publish Netboot',
    comando: './aux generate --apply',
    detalle: 'Compile portal pages, catalog.json, menu.ipxe, and components.ipxe.',
  },
];

/** Familias priorizadas para el bloque de salto rápido del panel principal. */
const GENERA_DESTACADOS = ['debian', 'alpine', 'fedora', 'arch', 'gentoo', 'ubuntu'] as const;

/**
 * Panel general del espacio de trabajo AUX.
 */
export function WorkspaceView({
  version,
  auditCheckedAt,
  auditCadence,
  entries,
  recipes,
  mirrors,
  modifiedCount,
  onNavigate,
  onSelectResource,
}: WorkspaceViewProps) {
  // Indicadores globales calculados directamente sobre el catálogo vivo
  const verificados = entries.filter((codex) => codex.audit.verified).length;
  const comprobados = entries.filter((codex) => codex.audit.status !== 'not-checked').length;
  const atestados = entries.filter((codex) => codex.audit.boot_test === 'login-reached').length;
  const recetasIpxeAprobadas = recipes.filter((receta) => receta.method === 'ipxe' && receta.menu_ready).length;
  const bytesAuditadosTotales = entries.reduce((suma, codex) => suma + (codex.size_bytes || 0), 0);

  // Selección representativa de recursos para acceso rápido por familia
  const recursosDestacados: CatalogEntry[] = [];
  for (const genus of GENERA_DESTACADOS) {
    const coincidencia =
      entries.find((codex) => codex.family === genus && codex.audit.verified) ||
      entries.find((codex) => codex.family === genus);
    if (coincidencia) recursosDestacados.push(coincidencia);
  }
  const listaDestacados = recursosDestacados.length >= 4 ? recursosDestacados : entries.slice(0, 6);

  /** Descripción operativa según la función del nodo espejo (Bastion vs Portal). */
  const describirSpeculum = (id: string) =>
    id === 'bastion'
      ? 'Dedicated download offload mirror with an independent SSD budget. Artifact presence is verified per checkstatus snapshot.'
      : 'Primary portal and netboot catalog host. Reachability of the web frontend never certifies individual artifact replicas.';

  return (
    <div className="space-y-8">
      <section className="border-b border-[#D7DFD8] pb-7">
        <p className="text-xs font-medium tracking-wide text-[#53645B]">
          AUX Assist Suite · Catálogo {version} · Suite for Media Preparation, Netboot Replication & System Assistance
        </p>
        <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-[-0.02em] text-[#17261F] sm:text-4xl">
          Unified control for the upstream crawler, PASCDE policies, OS profiles, and netboot recipes.
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#53645B]">
          Crawl and inspect all {entries.length} audited upstream artifacts from{' '}
          <a
            href="https://github.com/1wise/aux.1-s.es"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#28523D] underline decoration-[#28523D]/40 underline-offset-4 hover:decoration-[#28523D]"
          >
            1wise/aux.1-s.es
          </a>
          , edit 24-bit PASCDE priority and policy words separately from observed availability, generate Debian/Fedora/Alpine installation
          profiles, and compile structured <code className="text-[13px] text-[#17261F]">components.ipxe</code> menus.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-6 border-t border-[#E4EAE5] pt-6 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-[#53645B]">Catalog Entries</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#17261F] tabular-nums">{entries.length}</p>
            <p className="mt-1 text-xs text-[#53645B] tabular-nums">
              {comprobados} HTTP checked · {entries.length - comprobados} reference only
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">HTTP Verified</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#1F6A44] tabular-nums">{verificados}</p>
            <p className="mt-1 text-xs text-[#53645B] tabular-nums">
              {formatBytes(bytesAuditadosTotales)} cataloged · {auditCadence} audit
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">Approved iPXE Recipes</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#3B4A82] tabular-nums">
              {recetasIpxeAprobadas} / {recipes.length}
            </p>
            <p className="mt-1 text-xs text-[#53645B] tabular-nums">
              {atestados} boot login attested (S:8)
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">Local Edits Pending</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#C26D42] tabular-nums">{modifiedCount}</p>
            <p className="mt-1 text-xs text-[#53645B]">
              {modifiedCount > 0 ? 'Ready to export catalog.json' : 'Synced with upstream seed'}
            </p>
          </div>
        </div>
      </section>

      <section aria-label="Primary workflows">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-[#17261F]">Workspace Modules</h2>
          <span className="text-xs text-[#53645B] tabular-nums">
            Last HTTP audit: {auditCheckedAt ? auditCheckedAt.slice(0, 10) : 'Not published'}
          </span>
        </div>

        <a
          href="#crawler"
          onClick={(evento) => {
            evento.preventDefault();
            onNavigate('crawler');
          }}
          className="group mb-4 flex w-full flex-col justify-between rounded-lg border border-[#28523D]/40 bg-white p-5 text-left transition-colors hover:border-[#28523D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#28523D] sm:flex-row sm:items-center sm:gap-6"
        >
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <img
              src="/assets/blue-hibou.svg"
              alt="Blue Hibou shield — deployment & crawler notes"
              width={48}
              height={48}
              referrerPolicy="no-referrer"
              className="hidden h-12 w-12 shrink-0 object-contain sm:block"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs text-[#53645B]">
                <Radar className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
                <span className="font-mono">auxlib/catalog_sources.py · catalog_audit.py · catalog_repair.py</span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-[#17261F]">
                Catálogo AUX {version} · Full-Catalog Crawler &amp; Variant Studio ({entries.length} Resources)
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#53645B]">
                Sweep all {entries.length} catalog resources and 46 declared sources at C:0–C:3 depth, automatically
                discover sibling architectures, editions, and newer releases, and promote verified variants into your catalog.
              </p>
            </div>
          </div>
          <span className="mt-4 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#28523D] group-hover:underline sm:mt-0">
            Open Crawler Studio <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </a>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => onNavigate('catalogue')}
            className="group flex flex-col justify-between rounded-lg border border-[#D7DFD8] bg-white p-5 text-left transition-colors hover:border-[#28523D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#28523D]"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[#53645B]">
                <span className="font-mono">aux-catalog · aux-checkstatus</span>
                <Layers className="h-4 w-4 text-[#3B4A82]" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#17261F]">PASCDE 24-Bit Catalog & Status Matrix</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#53645B]">
                Inspect observed A/S status bits, edit P priority and CDE crawler/download/destination policies, record
                boot-to-login attestations, and import/export signed snapshots.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#28523D] group-hover:underline">
              Open Catalog Matrix <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('installer')}
            className="group flex flex-col justify-between rounded-lg border border-[#D7DFD8] bg-white p-5 text-left transition-colors hover:border-[#28523D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#28523D]"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[#53645B]">
                <span className="font-mono">aux-setup · aux-profile</span>
                <HardDrive className="h-4 w-4 text-[#0E7490]" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#17261F]">OS Installer & Profile Generator</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#53645B]">
                Select native Debian tasksel tasks, Fedora comps environments, or Alpine apk collections, validate
                target identity, and export preseed, Kickstart, or shell scripts.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#28523D] group-hover:underline">
              Configure OS Profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('recipes')}
            className="group flex flex-col justify-between rounded-lg border border-[#D7DFD8] bg-white p-5 text-left transition-colors hover:border-[#28523D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#28523D]"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[#53645B]">
                <span className="font-mono">components.ipxe · menu.ipxe</span>
                <Network className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#17261F]">Netboot Recipes & iPXE Compiler</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#53645B]">
                Review verified kernel and initrd SHA-256 digests for Debian Trixie, Fedora 45, Alpine 3.24, and Gentoo
                stage3, and build structured components.ipxe boot menus.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#28523D] group-hover:underline">
              Inspect Netboot Recipes <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('systems')}
            className="group flex flex-col justify-between rounded-lg border border-[#D7DFD8] bg-white p-5 text-left transition-colors hover:border-[#28523D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#28523D]"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-[#53645B]">
                <span className="font-mono">aux-enter · aux-observe · aux-release</span>
                <Terminal className="h-4 w-4 text-[#C26D42]" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#17261F]">Systems, Assistance & Release Pipeline</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#53645B]">
                Prepare guided LVM/chroot recovery sequences, osquery and osctrl HTTPS enrollment flags, VT6 consented
                support sessions, and phased mirror releases.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#28523D] group-hover:underline">
              Open Systems Workbench <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="text-lg font-semibold text-[#17261F]">Five-Phase Replication Cycle</h2>
          <p className="mt-1 text-sm text-[#53645B]">
            AUX separates dry-run planning from execution. Plans never write or download;{' '}
            <code className="font-mono text-xs text-[#17261F]">--apply</code> executes each phase explicitly.
          </p>
          <ol className="mt-4 divide-y divide-[#E4EAE5] rounded-lg border border-[#D7DFD8] bg-white">
            {GRADUS_CICLI.map((etapa) => (
              <li key={etapa.fase} className="flex flex-col gap-1.5 p-4 sm:flex-row sm:items-baseline sm:gap-4">
                <span className="font-mono text-xs font-semibold text-[#3B4A82] tabular-nums">{etapa.fase}.</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#17261F]">{etapa.titulo}</span>
                    <code className="font-mono text-xs text-[#28523D]">{etapa.comando}</code>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#53645B]">{etapa.detalle}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold text-[#17261F]">Mirror Nodes & Provenance</h2>
            <p className="mt-1 text-sm text-[#53645B]">
              Reachable web portals do not certify individual artifact replicas without{' '}
              <code className="font-mono text-xs text-[#17261F]">checkstatus</code>.
            </p>
            <div className="mt-4 divide-y divide-[#E4EAE5] rounded-lg border border-[#D7DFD8] bg-white">
              {mirrors.map((speculum) => (
                <div key={speculum.id} className="p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold capitalize text-[#17261F]">{speculum.id}</span>
                    <span className="font-mono text-xs text-[#53645B]">
                      Inventory: {speculum.inventory_status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <a
                      href={speculum.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#28523D] hover:underline"
                    >
                      {speculum.url} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    <span className="text-[#53645B]">Downloads: {speculum.downloads}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#53645B]">{describirSpeculum(speculum.id)}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold text-[#17261F]">Quick Jump Resources</h2>
              <button
                type="button"
                onClick={() => onNavigate('catalogue')}
                className="text-xs font-medium text-[#28523D] hover:underline"
              >
                View all {entries.length}
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#E4EAE5] rounded-lg border border-[#D7DFD8] bg-white">
              {listaDestacados.map((codex) => (
                <button
                  key={codex.id}
                  type="button"
                  onClick={() => onSelectResource(codex.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F6F7F5]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#17261F]">{codex.name}</p>
                    <p className="truncate text-xs text-[#53645B]">
                      {codex.family} · {codex.release} · {codex.architecture}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-[#3B4A82] tabular-nums">
                    CDE {codex.policy}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Identidad visual oficial de aux.1-s.es: Blue Hibou, Red Robin y María Auxiliadora */}
      <section aria-label="AUX visual emblems and heritage" className="border-t border-[#D7DFD8] pt-6">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[#17261F]">AUX Emblems, Precautions &amp; Heritage</h2>
          <p className="mt-1 text-xs text-[#53645B]">
            Preserved official visual signals and dedication from <code className="font-mono">aux.1-s.es</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <article className="flex items-start gap-3.5 rounded-lg border border-[#D7DFD8] bg-white p-4">
            <img
              src="/assets/blue-hibou.svg"
              alt="Blue Hibou shield emblem"
              width={52}
              height={52}
              referrerPolicy="no-referrer"
              className="h-13 w-13 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#17261F]">Blue Hibou · Deployment Notes</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
                Identifies active deployment, replication, and crawler notes across the AUX documentation and console.
              </p>
            </div>
          </article>

          <article className="flex items-start gap-3.5 rounded-lg border border-[#D7DFD8] bg-white p-4">
            <img
              src="/assets/red-robin.webp"
              alt="Red Robin shield emblem"
              width={52}
              height={52}
              referrerPolicy="no-referrer"
              className="h-13 w-13 shrink-0 rounded object-contain"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#17261F]">Red Robin · Precautions</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
                Marks safety boundaries: dry-run planning stays separate from <code className="font-mono">--apply</code>,
                and incomplete crawls preserve the last valid catalog.
              </p>
            </div>
          </article>

          <article className="flex items-start gap-3.5 rounded-lg border border-[#D7DFD8] bg-white p-4">
            <a
              href="https://commons.wikimedia.org/wiki/File:Mar%C3%ADa_Auxiliadora_Entera.jpg"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 overflow-hidden rounded border border-[#D7DFD8]"
            >
              <img
                src="/assets/maria-auxiliadora.jpg"
                alt="María Auxiliadora by Tommaso Andrea Lorenzone — public domain Wikimedia Commons"
                width={52}
                height={70}
                referrerPolicy="no-referrer"
                className="h-[70px] w-[52px] object-cover"
              />
            </a>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#17261F]">María Auxiliadora · Origin of AUX</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
                Painting by Tommaso Andrea Lorenzone (public domain via{' '}
                <a
                  href="https://commons.wikimedia.org/wiki/File:Mar%C3%ADa_Auxiliadora_Entera.jpg"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#28523D] hover:underline"
                >
                  Wikimedia Commons
                </a>
                ), origin of the name <strong>AUX</strong>.
              </p>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
