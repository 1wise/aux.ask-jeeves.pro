/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 · PANEL DE PUBLICACIÓN Y API (`aux.ask-jeeves.pro`)
 * ============================================================================
 * Timestamp: 2026-12-18
 * Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Presenta el posicionamiento comercial y técnico del rastreador AUX como
 *   primer rastreador insignia de Ask-Jeeves (`aux.ask-jeeves.pro`), permite
 *   probar en vivo las rutas públicas REST (`/api/health`,
 *   `/api/crawler/manifest`, `/api/crawler/catalog`) y entrega plantillas
 *   listas para producción (Caddy, Nginx, systemd y despliegue autónomo).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - pharos       (gr. φάρος, insignia) : ficha de publicación Ask-Jeeves Crawler 2.0.0
 *   - via          (lat. ruta)           : endpoint REST público probado en vivo
 *   - codexConfig  (lat. plantilla)      : configuración de despliegue seleccionada
 *   - chronosMs    (gr. χρόνος, tiempo)  : latencia medida en milisegundos
 * ============================================================================
 */

import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  Globe,
  Loader2,
  Play,
  Server,
} from 'lucide-react';
import {
  AUX_CONFIG,
  construirPlantillasDespliegue,
  PHAROS_ASK_JEEVES,
  type ModoEdicionAux,
} from '../lib/edition';
import { copyToClipboard, downloadJsonFile, downloadTextFile } from '../utils/download';

/** Propiedades recibidas por el panel de publicación independiente Ask-Jeeves. */
interface AskJeevesPublishPanelProps {
  catalogVersion: string;
  totalResources: number;
  totalFamilies: number;
  declaredSources: number;
  declaredSlots: number;
  editionMode: ModoEdicionAux;
  onChangeEditionMode: (modo: ModoEdicionAux) => void;
  onExportCatalog?: () => void;
}

type TipoPlantillaDespliegue = 'update' | 'config' | 'caddy' | 'nginx' | 'systemd' | 'build';

interface RutaPruebaApi {
  id: string;
  metodo: 'GET';
  ruta: string;
  resumen: string;
}

const VIAS_PRUEBA_API: RutaPruebaApi[] = [
  {
    id: 'health',
    metodo: 'GET',
    ruta: '/api/health',
    resumen: 'Liveness probe for reverse proxies, monitors, and uptime checks.',
  },
  {
    id: 'config',
    metodo: 'GET',
    ruta: '/api/config',
    resumen: 'Documented single-source JSON configuration (aux.config.json, no secrets).',
  },
  {
    id: 'models',
    metodo: 'GET',
    ruta: '/api/ai/models',
    resumen: 'Ask-Jeeves PRO v0.1.7 model integration catalog (6 embedded 1wise models + 7 Origin API families).',
  },
  {
    id: 'manifest',
    metodo: 'GET',
    ruta: '/api/crawler/manifest',
    resumen: 'Ask-Jeeves Crawler capability manifest, coverage breakdown, and safety contract.',
  },
  {
    id: 'catalog',
    metodo: 'GET',
    ruta: '/api/crawler/catalog?family=alpine&limit=5',
    resumen: 'Paginated public JSON feed of verified catalog resources filterable by family or category.',
  },
];

/**
 * Consola de publicación independiente y explorador de API pública para
 * `aux.ask-jeeves.pro`.
 */
export function AskJeevesPublishPanel({
  catalogVersion,
  totalResources,
  totalFamilies,
  declaredSources,
  declaredSlots,
  editionMode,
  onChangeEditionMode,
  onExportCatalog,
}: AskJeevesPublishPanelProps) {
  const [plantillaActiva, setPlantillaActiva] = useState<TipoPlantillaDespliegue>('update');
  const [claveCopiada, setClaveCopiada] = useState<string | null>(null);
  const [rutaProbando, setRutaProbando] = useState<string | null>(null);
  const [respuestaViva, setRespuestaViva] = useState<{
    ruta: string;
    httpStatus: number;
    chronosMs: number;
    cuerpo: string;
  } | null>(null);
  const [errorPrueba, setErrorPrueba] = useState<string | null>(null);

  const plantillas = useMemo(
    () => construirPlantillasDespliegue(catalogVersion, AUX_CONFIG.server.default_port),
    [catalogVersion],
  );

  const textoPlantillaActual =
    plantillaActiva === 'update'
      ? plantillas.comandosActualizacion
      : plantillaActiva === 'config'
        ? plantillas.auxConfigJson
        : plantillaActiva === 'caddy'
          ? plantillas.caddyfile
          : plantillaActiva === 'nginx'
            ? plantillas.nginx
            : plantillaActiva === 'systemd'
              ? plantillas.systemd
              : plantillas.comandosBuild;

  const comandoCurlBarrido = `curl -sS -X POST "${PHAROS_ASK_JEEVES.origen}/api/crawler/catalog-sweep" \\
  -H "Content-Type: application/json" \\
  -d '{"entryIds":["alpine-netboot-x86_64-alpine-netboot-3","debian-live-x86_64-debian-live-13"],"level":2}'`;

  const copiarConConfirmacion = async (clave: string, texto: string) => {
    const ok = await copyToClipboard(texto);
    if (ok) {
      setClaveCopiada(clave);
      setTimeout(() => {
        setClaveCopiada((prev) => (prev === clave ? null : prev));
      }, 2000);
    }
  };

  /** Ejecuta una consulta real contra la API local en ejecución para verificar la respuesta JSON. */
  const probarRutaViva = async (via: RutaPruebaApi) => {
    setRutaProbando(via.id);
    setErrorPrueba(null);
    const inicio = performance.now();
    try {
      const resp = await fetch(via.ruta);
      const texto = await resp.text();
      let datos: unknown;
      try {
        datos = JSON.parse(texto);
      } catch {
        throw new Error(
          `Endpoint ${via.ruta} returned non-JSON HTTP ${resp.status}. Ensure the AUX Node server (npm start) is running.`,
        );
      }
      setRespuestaViva({
        ruta: via.ruta,
        httpStatus: resp.status,
        chronosMs: Math.max(1, Math.round(performance.now() - inicio)),
        cuerpo: JSON.stringify(datos, null, 2),
      });
    } catch (error) {
      setErrorPrueba(error instanceof Error ? error.message : 'Unable to reach public crawler endpoint.');
    } finally {
      setRutaProbando(null);
    }
  };

  const descargarPaqueteDespliegue = () => {
    downloadJsonFile('aux-ask-jeeves-deploy.json', {
      schema: 'ask-jeeves-deploy-pack-v1',
      domain: PHAROS_ASK_JEEVES.dominio,
      origin: PHAROS_ASK_JEEVES.origen,
      version: PHAROS_ASK_JEEVES.version,
      catalog_version: catalogVersion,
      exported_at: new Date().toISOString(),
      dns: {
        record_type: 'A / AAAA (or CNAME to hosting edge)',
        host: 'aux',
        zone: PHAROS_ASK_JEEVES.dominioPadre,
        fqdn: PHAROS_ASK_JEEVES.dominio,
      },
      environment: {
        NODE_ENV: 'production',
        PORT: AUX_CONFIG.server.default_port,
        VITE_AUX_EDITION: AUX_CONFIG.edition.default_mode,
        PUBLIC_CRAWLER_ORIGIN: PHAROS_ASK_JEEVES.origen,
      },
      config: AUX_CONFIG,
      configs: plantillas,
    });
  };

  return (
    <div className="space-y-6" data-testid="ask-jeeves-publish-panel">
      {/* Bloque 1: Posicionamiento del primer rastreador oficial de Ask-Jeeves */}
      <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8EDE9] pb-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#28523D]">
              Ask-Jeeves Crawler v{PHAROS_ASK_JEEVES.version} · {PHAROS_ASK_JEEVES.dominio} · Catálogo AUX {catalogVersion}
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-[#17261F]">
              Standalone Crawler Publication for aux.ask-jeeves.pro
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              First flagship crawler of Ask-Jeeves — engineered to prove deterministic upstream discovery across{' '}
              <strong className="font-semibold text-[#17261F]">{totalResources}</strong> OS, ISO, rescue, and netboot
              resources ({totalFamilies} families) while preserving full compatibility with{' '}
              <a
                href={PHAROS_ASK_JEEVES.origenAuxOficial}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#28523D] hover:underline"
              >
                aux.1-s.es
              </a>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-md bg-[#EEF2EE] p-1"
              role="group"
              aria-label="Preview publication layout mode"
            >
              <button
                type="button"
                data-testid="mode-switch-standalone"
                onClick={() => onChangeEditionMode('standalone')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  editionMode === 'standalone'
                    ? 'bg-white text-[#17261F] shadow-xs'
                    : 'text-[#53645B] hover:text-[#17261F]'
                }`}
              >
                aux.ask-jeeves.pro Standalone
              </button>
              <button
                type="button"
                data-testid="mode-switch-suite"
                onClick={() => onChangeEditionMode('suite')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  editionMode === 'suite'
                    ? 'bg-white text-[#17261F] shadow-xs'
                    : 'text-[#53645B] hover:text-[#17261F]'
                }`}
              >
                aux.1-s.es Full Suite
              </button>
            </div>
          </div>
        </div>

        {/* Cadena mecanismo -> beneficio (3 pilares sin tarjetas anidadas) */}
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3 md:divide-x md:divide-[#E8EDE9]">
          <div className="md:pr-4">
            <p className="text-xs font-semibold text-[#17261F]">01. Zero-Payload Upstream Auditing</p>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              Uses bounded <code className="font-mono text-[#17261F]">HEAD</code> / 512B Range probes and a 4 MiB
              metadata cap to verify {totalResources} live OS images and tools without ever downloading multi-GB ISOs.
            </p>
          </div>
          <div className="md:px-4">
            <p className="text-xs font-semibold text-[#17261F]">02. Cryptographic Discovery &amp; Variants</p>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              Parses 12 official upstream formats ({declaredSources} sources · {declaredSlots} regex slots), iPXE menus,
              and <code className="font-mono text-[#17261F]">SHA256SUMS</code> to surface newer releases and sibling
              architectures automatically.
            </p>
          </div>
          <div className="md:pl-4">
            <p className="text-xs font-semibold text-[#17261F]">03. Machine-Readable Ask-Jeeves Feed</p>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              Exposes live <code className="font-mono text-[#17261F]">/api/crawler/manifest</code> and paginated{' '}
              <code className="font-mono text-[#17261F]">/api/crawler/catalog</code> JSON feeds ready for{' '}
              <span className="font-mono text-[#17261F]">{PHAROS_ASK_JEEVES.dominioPadre}</span> indexing and CI bots.
            </p>
          </div>
        </div>
      </section>

      {/* Bloque 1B: Repositorio GitHub y Zona de Descargas del Proyecto */}
      <section
        data-testid="project-downloads-zone"
        aria-label="GitHub repository and project downloads"
        className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8EDE9] pb-4">
          <div className="flex items-start gap-2.5 max-w-2xl">
            <GitBranch className="mt-0.5 h-4 w-4 text-[#28523D] shrink-0" aria-hidden="true" />
            <div>
              <p className="font-mono text-[11px] font-semibold text-[#28523D]">
                OPEN SOURCE REPOSITORY &amp; DOWNLOAD ZONE
              </p>
              <h3 className="mt-0.5 text-sm font-semibold text-[#17261F]">
                GitHub Source, Release Archives &amp; Project Downloads
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
                Clone, pull updates to Excalibur, or download the source archives, live {totalResources}-entry catalog,
                master configuration, and Excalibur installer directly.
              </p>
            </div>
          </div>

          <a
            href={PHAROS_ASK_JEEVES.repositorioGit}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="github-repo-primary-link"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#17261F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#28523D] transition-colors whitespace-nowrap shrink-0"
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            Open GitHub Repo
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Columna 1: Código fuente GitHub */}
          <div className="rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Archive className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
                <h4 className="text-xs font-semibold text-[#17261F]">GitHub Source &amp; Releases</h4>
              </div>
              <span className="font-mono text-[11px] text-[#53645B]">1wise/aux.1-s.es</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={PHAROS_ASK_JEEVES.descargaZipUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Source (.zip)
              </a>
              <a
                href={PHAROS_ASK_JEEVES.descargaTarGzUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Source (.tar.gz)
              </a>
              <a
                href={PHAROS_ASK_JEEVES.releasesGitUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                Releases
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 rounded border border-[#DCE4DE] bg-white px-2.5 py-1.5">
              <code className="truncate font-mono text-[11px] text-[#17261F]">
                git clone {PHAROS_ASK_JEEVES.repositorioGit}.git
              </code>
              <button
                type="button"
                onClick={() =>
                  void copiarConConfirmacion('git-clone', `git clone ${PHAROS_ASK_JEEVES.repositorioGit}.git`)
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#28523D] hover:underline shrink-0"
              >
                {claveCopiada === 'git-clone' ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Columna 2: Descargas directas de artefactos del proyecto */}
          <div className="rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
                <h4 className="text-xs font-semibold text-[#17261F]">Ask-Jeeves Crawler v{PHAROS_ASK_JEEVES.version}</h4>
              </div>
              <span className="font-mono text-[11px] text-[#53645B]">{totalResources} entries</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {onExportCatalog && (
                <button
                  type="button"
                  onClick={onExportCatalog}
                  className="inline-flex items-center gap-1.5 rounded bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  catalog.json
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadTextFile('aux.config.json', plantillas.auxConfigJson, 'application/json')}
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                aux.config.json
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('install-excalibur.sh', plantillas.scriptExcalibur, 'text/x-shellscript')
                }
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                install-excalibur.sh
              </button>
              <button
                type="button"
                onClick={descargarPaqueteDespliegue}
                className="inline-flex items-center gap-1.5 rounded border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Deploy Pack (.json)
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-[#53645B]">
              To update Excalibur after syncing to GitHub, run{' '}
              <code className="font-mono text-[#17261F]">bash deploy/install-excalibur.sh --pull</code> on the server.
            </p>
          </div>
        </div>
      </section>

      {/* Bloque 2: Explorador vivo de la API pública de aux.ask-jeeves.pro */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#E8EDE9] pb-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[#17261F]">
                Live Ask-Jeeves Crawler API Endpoints
              </h3>
            </div>
            <span className="font-mono text-[11px] text-[#53645B]">{PHAROS_ASK_JEEVES.origen}</span>
          </div>

          <div className="divide-y divide-[#EDF1EE]">
            {VIAS_PRUEBA_API.map((via) => (
              <div key={via.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#17261F] truncate">
                    <span className="text-[#1F6A44]">{via.metodo}</span> {via.ruta}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#53645B]">{via.resumen}</p>
                </div>
                <button
                  type="button"
                  disabled={rutaProbando !== null}
                  data-testid={`test-api-${via.id}`}
                  onClick={() => void probarRutaViva(via)}
                  className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {rutaProbando === via.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Play className="h-3 w-3" aria-hidden="true" />
                  )}
                  Test Live
                </button>
              </div>
            ))}
          </div>

          <div className="border-t border-[#E8EDE9] pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#17261F]">Live Sweep Example (POST)</p>
              <button
                type="button"
                onClick={() => void copiarConConfirmacion('curl-sweep', comandoCurlBarrido)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#28523D] hover:underline"
              >
                {claveCopiada === 'curl-sweep' ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Copy curl
                  </>
                )}
              </button>
            </div>
            <pre className="mt-2 overflow-x-auto rounded-md border border-[#DCE4DE] bg-[#F8FAF8] p-3 font-mono text-[11px] leading-relaxed text-[#17261F]">
              {comandoCurlBarrido}
            </pre>
          </div>
        </div>

        {/* Visor de respuesta JSON en vivo */}
        <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 flex flex-col lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#E8EDE9] pb-3">
            <h3 className="text-sm font-semibold text-[#17261F]">Live Response Inspector</h3>
            {respuestaViva && (
              <span className="font-mono text-[11px] text-[#1F6A44] tabular-nums">
                HTTP {respuestaViva.httpStatus} · {respuestaViva.chronosMs} ms
              </span>
            )}
          </div>

          {errorPrueba && (
            <div role="alert" className="mt-3 rounded-md border border-[#E5BCB5] bg-[#FFF5F3] p-3 text-xs text-[#8C2D1F]">
              {errorPrueba}
            </div>
          )}

          {!respuestaViva ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center text-xs text-[#53645B]">
              <p className="font-medium text-[#17261F]">No endpoint queried yet.</p>
              <p className="mt-1 max-w-sm">
                Click <strong className="text-[#17261F]">Test Live</strong> on{' '}
                <code className="font-mono">/api/crawler/manifest</code> or{' '}
                <code className="font-mono">/api/crawler/catalog</code> to inspect the real JSON payload served for{' '}
                {PHAROS_ASK_JEEVES.dominio}.
              </p>
            </div>
          ) : (
            <div className="mt-3 flex-1 space-y-2" data-testid="live-api-response">
              <div className="flex items-center justify-between text-[11px] text-[#53645B]">
                <span className="font-mono font-medium text-[#17261F]">{respuestaViva.ruta}</span>
                <button
                  type="button"
                  onClick={() => void copiarConConfirmacion('json-resp', respuestaViva.cuerpo)}
                  className="inline-flex items-center gap-1 font-medium text-[#28523D] hover:underline"
                >
                  {claveCopiada === 'json-resp' ? 'Copied JSON' : 'Copy JSON'}
                </button>
              </div>
              <pre className="max-h-[340px] overflow-auto rounded-md border border-[#DCE4DE] bg-[#F8FAF8] p-3 font-mono text-[11px] leading-relaxed text-[#17261F]">
                {respuestaViva.cuerpo}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* Bloque 3: Paquete de despliegue independiente para aux.ask-jeeves.pro */}
      <section className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EDE9] pb-3">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[#17261F]">
                Excalibur Production Deploy Pack for {PHAROS_ASK_JEEVES.dominio} (A + AAAA)
              </h3>
              <p className="text-xs text-[#53645B]">
                Dual-stack IPv4/IPv6 ready for <code className="font-mono text-[#17261F]">aux.ask-jeeves.pro</code> on
                Excalibur — copy any config below or run{' '}
                <code className="font-mono text-[#17261F]">deploy/install-excalibur.sh</code>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copiarConConfirmacion('deploy-tpl', textoPlantillaActual)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
            >
              {claveCopiada === 'deploy-tpl' ? (
                <Check className="h-3.5 w-3.5 text-[#1F6A44]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {claveCopiada === 'deploy-tpl' ? 'Copied' : 'Copy Config'}
            </button>
            <button
              type="button"
              onClick={descargarPaqueteDespliegue}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download Deploy Pack
            </button>
          </div>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-md bg-[#EEF2EE] p-1" role="tablist" aria-label="Deploy configuration templates">
          {(
            [
              ['update', 'Update Excalibur (git pull)'],
              ['config', 'aux.config.json'],
              ['caddy', 'Caddyfile (Auto TLS)'],
              ['nginx', 'Nginx + Certbot'],
              ['systemd', 'systemd Service'],
              ['build', 'First Install CLI'],
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={plantillaActiva === id}
              onClick={() => setPlantillaActiva(id)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                plantillaActiva === id
                  ? 'bg-white text-[#17261F] shadow-xs'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>

        <pre className="max-h-[420px] overflow-auto rounded-md border border-[#DCE4DE] bg-[#F8FAF8] p-4 font-mono text-xs leading-relaxed text-[#17261F]">
          {textoPlantillaActual}
        </pre>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8EDE9] pt-3 text-xs text-[#53645B]">
          <span>
            Live endpoints ready at{' '}
            <a
              href="/api/crawler/manifest"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[#28523D] hover:underline"
            >
              /api/crawler/manifest
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>{' '}
            ·{' '}
            <a
              href="/api/health"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[#28523D] hover:underline"
            >
              /api/health
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </span>
          <span className="font-mono text-[11px]">Ask-Jeeves Crawler v{PHAROS_ASK_JEEVES.version} · Catálogo AUX {catalogVersion}</span>
        </div>
      </section>
    </div>
  );
}
