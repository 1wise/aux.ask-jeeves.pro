/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · ESTUDIO DE RASTREO COMPLETO (367+ RECURSOS Y VARIANTES)
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Consola integral del rastreador AUX 8.0.1-beta.9 dividida en 4 pestañas:
 *   1. Full Catalog Crawler (367+): barrido por bloques sobre TODOS los
 *      recursos de `catalog.json` con barra de progreso, pausa/parada limpia
 *      vía `AbortController`, descubrimiento automático de variantes hermanas
 *      (nuevas versiones, arquitecturas, ediciones, componentes netboot y
 *      `SHA256SUMS`) e incorporación en un clic al catálogo vivo.
 *   2. Declared Sources (46 fuentes · 71 ranuras): motor de adaptadores oficiales.
 *   3. Candidate URL Repair & Probe (`catalog_repair`): sondeo acotado con
 *      emblema oficial Red Robin de precauciones.
 *   4. Crawler Levels & Precautions: contrato C:0..C:3 acompañado por los
 *      emblemas oficiales Blue Hibou (despliegue/rastreo) y Red Robin (seguridad).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - codex / codices   (lat. entrada/s)      : recursos del catálogo completo
 *   - morphe            (gr. μορφή, variante) : variantes hermanas descubiertas
 *   - fons / fontes     (lat. fuente/s)       : fuentes oficiales declaradas
 *   - cavum / cava      (lat. ranura/s)       : ranuras regex de artefactos
 *   - gradus            (lat. nivel/grado)    : nivel de profundidad C:0..C:3
 *   - tabula            (lat. pestaña)        : subpestaña activa del estudio
 *   - pharos            (gr. φάρος, faro)     : indicadores globales de sesión
 *   - cursus            (lat. barrido)        : ejecución en curso / progreso
 * ============================================================================
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AuxRecipe,
  CandidateProbeResult,
  CatalogEntry,
  CatalogSweepItemResult,
  CrawlRunResult,
  CrawlerBundle,
  CrawlerLevel,
  DiscoveredVariant,
  DownloadSlot,
  DownloadSource,
  ResolvedArtifact,
  VariantKind,
  WeeklyProposalMergeResult,
  WeeklyProposalSummary,
} from '../types/aux';
import { formatBytes } from '../lib/policy24';
import {
  clasificarCategoriaRecurso,
  intercalarPorFamilia,
  type CategoriaCatalogo,
} from '../lib/variants';
import { copyToClipboard, downloadJsonFile } from '../utils/download';
import { AUX_CONFIG, PHAROS_ASK_JEEVES, type ModoEdicionAux } from '../lib/edition';
import { WeeklyProposalPanel } from './WeeklyProposalPanel';
import { AskJeevesPublishPanel } from './AskJeevesPublishPanel';
import { AskJeevesAiPanel } from './AskJeevesAiPanel';
import { RegistryPanel } from './RegistryPanel';

/** Subpestañas internas del Estudio de Rastreo. */
export type TabulaRastreador = 'catalog' | 'ai' | 'registry' | 'proposal' | 'sources' | 'repair' | 'policy' | 'publish';

/** Propiedades recibidas por el componente CrawlerView. */
interface CrawlerViewProps {
  bundle: CrawlerBundle;
  catalogVersion: string;
  entries: CatalogEntry[];
  recipes: AuxRecipe[];
  weeklyProposal?: WeeklyProposalSummary;
  editionMode: ModoEdicionAux;
  onChangeEditionMode: (modo: ModoEdicionAux) => void;
  activeTab?: TabulaRastreador;
  onTabChange?: (tab: TabulaRastreador) => void;
  onApplyArtifacts: (sourceId: string, artifacts: ResolvedArtifact[]) => number;
  onApplyCandidate: (probe: CandidateProbeResult) => void;
  onSyncCatalogSweep: (result: CatalogSweepItemResult) => void;
  onAddDiscoveredVariant: (parentEntry: CatalogEntry, variant: DiscoveredVariant) => boolean;
  onApplyWeeklyProposal: (result: WeeklyProposalMergeResult) => void;
  onAddRecipe: (recipe: AuxRecipe) => void;
  onExportCatalog: () => void;
}

/** Filtro de estado de barrido del catálogo completo. */
type FiltroEstadoBarrido = 'all' | 'pending' | 'reachable' | 'with-variants' | 'issues';

/** Tamaño de bloque por petición HTTP al barrer el catálogo (desde `/aux.config.json`). */
const TAMANO_BLOQUE_BARRIDO = Math.max(1, AUX_CONFIG.crawler.max_catalog_entries_per_chunk);

/**
 * Diccionario de metadatos descriptivos para los cuatro niveles de rastreo
 * definidos por los bits C:9-8 de la palabra PASCDE de 24 bits.
 */
const LOGOS_GRADUS: Record<
  CrawlerLevel,
  { codigo: string; rotulo: string; resumen: string }
> = {
  0: {
    codigo: 'C:0',
    rotulo: 'Disabled (Dry-Run)',
    resumen: 'Inspects planned URLs, parent index paths, and host allowlists with zero network traffic.',
  },
  1: {
    codigo: 'C:1',
    rotulo: 'Reachability (HEAD)',
    resumen: 'Runs bounded HTTP HEAD (or 512B Range fallback) on each target URL without fetching directory indexes.',
  },
  2: {
    codigo: 'C:2',
    rotulo: 'Resolve + Variants',
    resumen: 'Probes each resource, inspects its parent directory/index, pulls SHA256SUMS, and classifies sibling variants.',
  },
  3: {
    codigo: 'C:3',
    rotulo: 'Deep Verify',
    resumen: 'Performs Level 2 discovery plus live HEAD verification on newly discovered variant payloads.',
  },
};

/** Etiquetas legibles y tonos sobrios para cada clasificación de variante descubierta. */
const ETIQUETAS_MORPHE: Record<VariantKind, { rotulo: string; tono: string }> = {
  'newer-release': { rotulo: 'Newer release', tono: 'text-[#1F6A44] font-semibold' },
  'arch-variant': { rotulo: 'Arch variant', tono: 'text-[#3B4A82] font-semibold' },
  'edition-variant': { rotulo: 'Edition variant', tono: 'text-[#0E7490] font-semibold' },
  'netboot-component': { rotulo: 'Netboot file', tono: 'text-[#28523D] font-medium' },
  'checksum-manifest': { rotulo: 'Checksums', tono: 'text-[#6B5A2E] font-medium' },
  'sibling-artifact': { rotulo: 'Sibling media', tono: 'text-[#53645B] font-medium' },
};

/** Etiquetas de categorías de ecosistema para explorar y barrer todas las distros y herramientas. */
const CATEGORIAS_ECOSISTEMA: Array<{ id: CategoriaCatalogo; rotulo: string }> = [
  { id: 'all', rotulo: 'All Distros & Tools' },
  { id: 'linux-distros', rotulo: 'Linux Distros' },
  { id: 'rescue-tools', rotulo: 'Rescue & Tools' },
  { id: 'netboot-menus', rotulo: 'Netboot / iPXE' },
  { id: 'servers-routers', rotulo: 'Servers & Routers' },
  { id: 'bsd-alt', rotulo: 'BSD & Alt OS' },
  { id: 'windows-macos', rotulo: 'Windows & macOS' },
];

/**
 * Vista interactiva del rastreador completo de los 367+ recursos, descubrimiento
 * de variantes, fuentes declaradas y verificador de URLs candidatas.
 */
export function CrawlerView({
  bundle,
  catalogVersion,
  entries,
  recipes,
  weeklyProposal,
  editionMode,
  onChangeEditionMode,
  activeTab,
  onTabChange,
  onApplyArtifacts,
  onApplyCandidate,
  onSyncCatalogSweep,
  onAddDiscoveredVariant,
  onApplyWeeklyProposal,
  onAddRecipe,
  onExportCatalog,
}: CrawlerViewProps) {
  const [tabulaInterna, setTabulaInterna] = useState<TabulaRastreador>('catalog');
  const tabulaActiva = activeTab ?? tabulaInterna;
  const cambiarTabula = (siguienteTab: TabulaRastreador) => {
    setTabulaInterna(siguienteTab);
    onTabChange?.(siguienteTab);
  };
  const [gradusActivo, setGradusActivo] = useState<CrawlerLevel>(
    ([0, 1, 2, 3].includes(AUX_CONFIG.crawler.default_depth_level)
      ? AUX_CONFIG.crawler.default_depth_level
      : 2) as CrawlerLevel,
  );
  const [descubrirVariantesActivo, setDescubrirVariantesActivo] = useState(
    AUX_CONFIG.crawler.discover_variants_by_default,
  );

  // -------------------------------------------------------------------------
  // Estado Pestaña 1: Barrido del Catálogo Completo (685+ recursos)
  // -------------------------------------------------------------------------
  const paramsIniciales = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search);
    } catch {
      return new URLSearchParams();
    }
  }, []);
  const [consultaCatalogo, setConsultaCatalogo] = useState(() => paramsIniciales.get('q') || '');
  const [filtroCategoriaCatalogo, setFiltroCategoriaCatalogo] = useState<CategoriaCatalogo>(() => {
    const cat = paramsIniciales.get('cat') as CategoriaCatalogo | null;
    const validas: CategoriaCatalogo[] = [
      'all',
      'linux-distros',
      'rescue-tools',
      'netboot-menus',
      'servers-routers',
      'bsd-alt',
      'windows-macos',
    ];
    return cat && validas.includes(cat) ? cat : 'all';
  });
  const [filtroFamiliaCatalogo, setFiltroFamiliaCatalogo] = useState(
    () => paramsIniciales.get('family') || 'all',
  );
  const [filtroEstadoCatalogo, setFiltroEstadoCatalogo] = useState<FiltroEstadoBarrido>('all');
  const [ordenDiverso, setOrdenDiverso] = useState(true);
  const filasIniciales = AUX_CONFIG.crawler.ui_initial_visible_rows ?? 100;
  const pasoPaginacionFilas = AUX_CONFIG.crawler.ui_rows_page_step ?? 250;
  const [limiteFilasVisibles, setLimiteFilasVisibles] = useState<number>(filasIniciales);
  const [soloVariantesNuevas, setSoloVariantesNuevas] = useState(false);
  const [codexSeleccionadoId, setCodexSeleccionadoId] = useState<string>(() => {
    const entryParam = paramsIniciales.get('entry');
    if (entryParam && entries.some((e) => e.id === entryParam)) return entryParam;
    return entries.find((e) => e.id === 'debian-testing-amd64')?.id || entries[0]?.id || '';
  });
  const [panelCompartirAbierto, setPanelCompartirAbierto] = useState(false);
  const [enlaceCompartidoCopiado, setEnlaceCompartidoCopiado] = useState(false);

  const construirUrlCompartible = () => {
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('tab', tabulaActiva);
      if (editionMode === 'standalone') url.searchParams.set('mode', 'standalone');
      if (tabulaActiva === 'catalog') {
        if (consultaCatalogo.trim()) url.searchParams.set('q', consultaCatalogo.trim());
        if (filtroCategoriaCatalogo !== 'all') url.searchParams.set('cat', filtroCategoriaCatalogo);
        if (filtroFamiliaCatalogo !== 'all') url.searchParams.set('family', filtroFamiliaCatalogo);
        if (codexSeleccionadoId) url.searchParams.set('entry', codexSeleccionadoId);
      }
      return url.toString();
    } catch {
      return `${PHAROS_ASK_JEEVES.origen}/?tab=${encodeURIComponent(tabulaActiva)}`;
    }
  };
  const [resultadosCatalogo, setResultadosCatalogo] = useState<Record<string, CatalogSweepItemResult>>({});
  const [entradasEnCurso, setEntradasEnCurso] = useState<Set<string>>(new Set());
  const [barridoMasivoActivo, setBarridoMasivoActivo] = useState(false);
  const [progresoBarrido, setProgresoBarrido] = useState<{ completados: number; total: number }>({
    completados: 0,
    total: 0,
  });
  const abortadorBarridoRef = useRef<AbortController | null>(null);

  // -------------------------------------------------------------------------
  // Estado Pestaña 2: Fuentes Declaradas (46 sources / 71 slots)
  // -------------------------------------------------------------------------
  const [filtroFormato, setFiltroFormato] = useState('all');
  const [consultaFuentes, setConsultaFuentes] = useState('');
  const [fonsSeleccionadoId, setFonsSeleccionadoId] = useState<string>(
    bundle.download_sources.find((fons) => fons.id === 'alpine-x86_64')?.id ||
      bundle.download_sources[0]?.id ||
      '',
  );
  const [fructusPorFons, setFructusPorFons] = useState<Record<string, CrawlRunResult>>({});
  const [cursusFuentesActivos, setCursusFuentesActivos] = useState<Set<string>>(new Set());

  // Mensajes transitorios compartidos
  const [errorLote, setErrorLote] = useState<string | null>(null);
  const [avisoAplicado, setAvisoAplicado] = useState<string | null>(null);

  // -------------------------------------------------------------------------
  // Estado Pestaña 3: Sondeo manual de URL candidata (catalog_repair)
  // -------------------------------------------------------------------------
  const [nexusCandidato, setNexusCandidato] = useState(
    'https://cdimage.debian.org/cdimage/weekly-builds/amd64/iso-cd/debian-testing-amd64-netinst.iso',
  );
  const [cavumCandidatoId, setCavumCandidatoId] = useState('');
  const [sondeandoCandidata, setSondeandoCandidata] = useState(false);
  const [resultadoSonda, setResultadoSonda] = useState<CandidateProbeResult | null>(null);

  // Cancela limpiamente cualquier barrido en curso al desmontar el componente
  useEffect(() => {
    return () => {
      abortadorBarridoRef.current?.abort();
    };
  }, []);

  /** Conjunto O(1) de URLs ya presentes en el catálogo vivo (actualizado al añadir variantes). */
  const urlsCatalogoVivo = useMemo(
    () => new Set(entries.map((e) => e.original_url.trim().toLowerCase())),
    [entries],
  );

  /** Recuento por categoría de ecosistema sobre los 367+ recursos. */
  const conteosCategoria = useMemo(() => {
    const mapa: Record<CategoriaCatalogo, number> = {
      all: entries.length,
      'linux-distros': 0,
      'rescue-tools': 0,
      'netboot-menus': 0,
      'servers-routers': 0,
      'bsd-alt': 0,
      'windows-macos': 0,
    };
    for (const codex of entries) {
      mapa[clasificarCategoriaRecurso(codex)] += 1;
    }
    return mapa;
  }, [entries]);

  /** Total global de familias de distros y herramientas presentes en todo el catálogo. */
  const totalFamiliasCatalogo = useMemo(
    () => new Set(entries.map((codex) => codex.family)).size,
    [entries],
  );

  /** Familias ordenadas por volumen dentro de la categoría activa para filtrar los 367+ recursos. */
  const familiasCatalogo = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const codex of entries) {
      if (
        filtroCategoriaCatalogo !== 'all' &&
        clasificarCategoriaRecurso(codex) !== filtroCategoriaCatalogo
      ) {
        continue;
      }
      mapa.set(codex.family, (mapa.get(codex.family) || 0) + 1);
    }
    return Array.from(mapa.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [entries, filtroCategoriaCatalogo]);

  /** Entradas filtradas del catálogo completo (con orden rotativo por familia activado por defecto). */
  const entradasFiltradas = useMemo(() => {
    const aguja = consultaCatalogo.trim().toLowerCase();
    const coincidencias = entries.filter((codex) => {
      if (
        filtroCategoriaCatalogo !== 'all' &&
        clasificarCategoriaRecurso(codex) !== filtroCategoriaCatalogo
      ) {
        return false;
      }
      if (filtroFamiliaCatalogo !== 'all' && codex.family !== filtroFamiliaCatalogo) return false;

      const res = resultadosCatalogo[codex.id];
      if (filtroEstadoCatalogo === 'pending' && res) return false;
      if (filtroEstadoCatalogo === 'reachable' && res?.status !== 'reachable') return false;
      if (filtroEstadoCatalogo === 'with-variants' && (!res || res.variants.length === 0)) return false;
      if (
        filtroEstadoCatalogo === 'issues' &&
        (!res || res.status === 'reachable' || res.status === 'dry-run')
      ) {
        return false;
      }

      if (!aguja) return true;
      const pajar = `${codex.id} ${codex.name} ${codex.family} ${codex.release} ${codex.architecture} ${codex.original_url}`.toLowerCase();
      return pajar.includes(aguja);
    });
    return ordenDiverso ? intercalarPorFamilia(coincidencias) : coincidencias;
  }, [
    entries,
    consultaCatalogo,
    filtroCategoriaCatalogo,
    filtroFamiliaCatalogo,
    filtroEstadoCatalogo,
    ordenDiverso,
    resultadosCatalogo,
  ]);

  useEffect(() => {
    setLimiteFilasVisibles(filasIniciales);
  }, [
    filasIniciales,
    consultaCatalogo,
    filtroCategoriaCatalogo,
    filtroFamiliaCatalogo,
    filtroEstadoCatalogo,
    ordenDiverso,
  ]);

  const entradasVisibles = entradasFiltradas.slice(0, limiteFilasVisibles);

  const codexActivo: CatalogEntry | undefined =
    entries.find((e) => e.id === codexSeleccionadoId) || entradasFiltradas[0];
  const resultadoCodexActivo = codexActivo ? resultadosCatalogo[codexActivo.id] : undefined;

  /** KPIs globales del barrido sobre el catálogo completo. */
  const pharosCatalogo = useMemo(() => {
    const lista = Object.values(resultadosCatalogo);
    const alcanzables = lista.filter((r) => r.status === 'reachable').length;
    const incidencias = lista.filter(
      (r) => r.status === 'error' || r.status === 'missing' || r.status === 'unexpected-html',
    ).length;
    let totalVariantes = 0;
    let nuevasVariantes = 0;
    for (const r of lista) {
      totalVariantes += r.variants.length;
      for (const v of r.variants) {
        if (!v.already_in_catalog && !urlsCatalogoVivo.has(v.original_url.trim().toLowerCase())) {
          nuevasVariantes += 1;
        }
      }
    }
    return {
      rastreados: lista.length,
      alcanzables,
      incidencias,
      totalVariantes,
      nuevasVariantes,
    };
  }, [resultadosCatalogo, urlsCatalogoVivo]);

  /** Recuento ordenado de formatos adaptadores declarados en el lote oficial. */
  const formatosDisponibles = useMemo(() => {
    const mapaConteo = new Map<string, number>();
    for (const fons of bundle.download_sources) {
      mapaConteo.set(fons.format, (mapaConteo.get(fons.format) || 0) + 1);
    }
    return Array.from(mapaConteo.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [bundle.download_sources]);

  /** Índice de ranuras regex agrupadas por `source_id`. */
  const cavaPorFons = useMemo(() => {
    const mapa = new Map<string, DownloadSlot[]>();
    for (const cavum of bundle.download_slots) {
      const lista = mapa.get(cavum.source_id) || [];
      lista.push(cavum);
      mapa.set(cavum.source_id, lista);
    }
    return mapa;
  }, [bundle.download_slots]);

  /** Fuentes declaradas filtradas. */
  const fontesFiltradas = useMemo(() => {
    const aguja = consultaFuentes.trim().toLowerCase();
    return bundle.download_sources.filter((fons) => {
      if (filtroFormato !== 'all' && fons.format !== filtroFormato) return false;
      if (!aguja) return true;
      const cava = cavaPorFons.get(fons.id) || [];
      const pajar = [
        fons.id,
        fons.format,
        fons.url,
        ...fons.allowed_hosts,
        ...(fons.mirror_redirect_origins || []),
        ...cava.map((c) => `${c.id} ${c.family} ${c.architecture} ${c.label || ''}`),
      ]
        .join(' ')
        .toLowerCase();
      return pajar.includes(aguja);
    });
  }, [bundle.download_sources, filtroFormato, consultaFuentes, cavaPorFons]);

  const fonsActivo: DownloadSource | undefined =
    bundle.download_sources.find((fons) => fons.id === fonsSeleccionadoId) || fontesFiltradas[0];
  const cavaActivas = fonsActivo ? cavaPorFons.get(fonsActivo.id) || [] : [];
  const fructusActivo = fonsActivo ? fructusPorFons[fonsActivo.id] : undefined;

  // -------------------------------------------------------------------------
  // Acciones Pestaña 1: Barrido por bloques sobre el Catálogo Completo (367+)
  // -------------------------------------------------------------------------

  /** Detiene inmediatamente un barrido masivo en ejecución sin perder los resultados obtenidos. */
  const detenerBarridoMasivo = () => {
    abortadorBarridoRef.current?.abort();
    abortadorBarridoRef.current = null;
    setBarridoMasivoActivo(false);
    setEntradasEnCurso(new Set());
    setAvisoAplicado('Catalog sweep stopped. All completed resource results and discovered variants are preserved.');
  };

  /**
   * Ejecuta un barrido en bloques de 10 contra `POST /api/crawler/catalog-sweep`
   * para uno, un subconjunto filtrado o los 367+ recursos completos del catálogo.
   */
  const ejecutarBarridoCatalogo = async (idsObjetivo: string[]) => {
    // Filtra a IDs presentes en el catálogo oficial del servidor (entradas recién añadidas en cliente no existen en servidor)
    const idsUnicos = Array.from(new Set(idsObjetivo));
    if (idsUnicos.length === 0) return;

    abortadorBarridoRef.current?.abort();
    const controlador = new AbortController();
    abortadorBarridoRef.current = controlador;

    setErrorLote(null);
    setAvisoAplicado(null);
    const esMasivo = idsUnicos.length > 1;
    if (esMasivo) setBarridoMasivoActivo(true);
    setProgresoBarrido({ completados: 0, total: idsUnicos.length });

    let procesados = 0;

    try {
      for (let offset = 0; offset < idsUnicos.length; offset += TAMANO_BLOQUE_BARRIDO) {
        if (controlador.signal.aborted) break;
        const bloque = idsUnicos.slice(offset, offset + TAMANO_BLOQUE_BARRIDO);

        setEntradasEnCurso(new Set(bloque));

        const respuesta = await fetch('/api/crawler/catalog-sweep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controlador.signal,
          body: JSON.stringify({
            entryIds: bloque,
            level: gradusActivo,
            discoverVariants: descubrirVariantesActivo,
          }),
        });

        const textoRespuesta = await respuesta.text();
        let datos: { results?: CatalogSweepItemResult[]; error?: string } = {};
        try {
          datos = textoRespuesta ? (JSON.parse(textoRespuesta) as typeof datos) : {};
        } catch {
          throw new Error(
            `Crawler API (/api/crawler/catalog-sweep) returned non-JSON HTTP ${respuesta.status}. Ensure the AUX Node server (npm start / node server.ts) is running behind your host.`,
          );
        }

        if (!respuesta.ok || !datos.results) {
          throw new Error(datos.error || `Catalog sweep returned HTTP ${respuesta.status}.`);
        }

        setResultadosCatalogo((previo) => {
          const siguiente = { ...previo };
          for (const item of datos.results!) {
            siguiente[item.entry_id] = item;
          }
          return siguiente;
        });

        for (const item of datos.results) {
          onSyncCatalogSweep(item);
        }

        procesados += bloque.length;
        setProgresoBarrido({ completados: procesados, total: idsUnicos.length });
      }

      if (!controlador.signal.aborted && esMasivo) {
        setAvisoAplicado(`Completed catalog sweep for ${procesados} resource(s) at ${LOGOS_GRADUS[gradusActivo].codigo}.`);
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        setErrorLote(error instanceof Error ? error.message : 'Unable to complete catalog sweep.');
      }
    } finally {
      setEntradasEnCurso(new Set());
      setBarridoMasivoActivo(false);
      if (abortadorBarridoRef.current === controlador) {
        abortadorBarridoRef.current = null;
      }
    }
  };

  const manejarBarridoCompleto = () => {
    // Recorre TODAS las distros y herramientas en orden rotativo por familia (round-robin)
    const ordenados = intercalarPorFamilia(
      entries.filter((e) => !e.identity.startsWith('discovered-')),
    );
    const idsTodos = ordenados.map((e) => e.id);
    if (idsTodos.length > 0) {
      void ejecutarBarridoCatalogo(idsTodos);
    }
  };

  const manejarBarridoFiltrado = () => {
    const idsLote = entradasFiltradas
      .filter((e) => !e.identity.startsWith('discovered-'))
      .slice(0, 12)
      .map((e) => e.id);
    if (idsLote.length > 0) {
      setCodexSeleccionadoId(idsLote[0]);
      void ejecutarBarridoCatalogo(idsLote);
    }
  };

  const manejarExportarInformeBarrido = () => {
    downloadJsonFile('aux-full-catalog-sweep.json', {
      schema: 'aux-catalog-sweep-v1',
      version: bundle.version,
      exported_at: new Date().toISOString(),
      total_catalog_entries: entries.length,
      crawled_entries: Object.keys(resultadosCatalogo).length,
      results: Object.values(resultadosCatalogo),
      declared_source_runs: Object.values(fructusPorFons),
    });
  };

  // -------------------------------------------------------------------------
  // Acciones Pestaña 2: Ejecutor de Fuentes Declaradas (46 sources)
  // -------------------------------------------------------------------------

  const ejecutarRastreoFuentes = async (identificadores: string[]) => {
    if (identificadores.length === 0) return;
    setErrorLote(null);
    setAvisoAplicado(null);
    setCursusFuentesActivos((previo) => {
      const siguiente = new Set(previo);
      for (const id of identificadores) siguiente.add(id);
      return siguiente;
    });

    try {
      const respuesta = await fetch('/api/crawler/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceIds: identificadores, level: gradusActivo }),
      });
      const textoRespuesta = await respuesta.text();
      let datos: { results?: CrawlRunResult[]; error?: string } = {};
      try {
        datos = textoRespuesta ? (JSON.parse(textoRespuesta) as typeof datos) : {};
      } catch {
        throw new Error(
          `Crawler API (/api/crawler/run) returned non-JSON HTTP ${respuesta.status}. Ensure the AUX Node server (npm start / node server.ts) is running.`,
        );
      }
      if (!respuesta.ok || !datos.results) {
        throw new Error(datos.error || `Crawler endpoint returned HTTP ${respuesta.status}.`);
      }
      setFructusPorFons((previo) => {
        const siguiente = { ...previo };
        for (const resultado of datos.results!) {
          siguiente[resultado.source_id] = resultado;
        }
        return siguiente;
      });
    } catch (error) {
      setErrorLote(error instanceof Error ? error.message : 'Unable to execute crawler run.');
    } finally {
      setCursusFuentesActivos((previo) => {
        const siguiente = new Set(previo);
        for (const id of identificadores) siguiente.delete(id);
        return siguiente;
      });
    }
  };

  const manejarAplicarActivosFuente = () => {
    if (!fonsActivo || !fructusActivo || fructusActivo.artifacts.length === 0) return;
    const actualizados = onApplyArtifacts(fonsActivo.id, fructusActivo.artifacts);
    setAvisoAplicado(
      actualizados > 0
        ? `Synced ${actualizados} catalog resource(s) from "${fonsActivo.id}" (URL, release, SHA-256, and observed A:4 Origin updated).`
        : `Recorded ${fructusActivo.artifacts.length} resolved artifact(s) from "${fonsActivo.id}" into active session.`,
    );
  };

  // -------------------------------------------------------------------------
  // Acciones Pestaña 3: Sonda de URL candidata (catalog_repair)
  // -------------------------------------------------------------------------

  const manejarSondaCandidata = async (evento: React.FormEvent) => {
    evento.preventDefault();
    const urlLimpia = nexusCandidato.trim();
    if (!urlLimpia) {
      setResultadoSonda({
        ok: false,
        url: '',
        matched_slot_id: cavumCandidatoId || null,
        matched_source_id: null,
        extracted_release: null,
        http_status: null,
        size_bytes: null,
        elapsed_ms: 0,
        status: 'invalid',
        error: 'Enter a candidate HTTPS/HTTP URL before running the verifier.',
      });
      return;
    }

    setSondeandoCandidata(true);
    setResultadoSonda(null);
    try {
      const respuesta = await fetch('/api/crawler/probe-candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlLimpia,
          slotId: cavumCandidatoId || undefined,
        }),
      });
      const textoRespuesta = await respuesta.text();
      let datos: CandidateProbeResult;
      try {
        datos = JSON.parse(textoRespuesta) as CandidateProbeResult;
      } catch {
        throw new Error(
          `Candidate probe API (/api/crawler/probe-candidate) returned non-JSON HTTP ${respuesta.status}. Ensure the AUX Node server is running.`,
        );
      }
      setResultadoSonda(datos);
    } catch (error) {
      setResultadoSonda({
        ok: false,
        url: urlLimpia,
        matched_slot_id: cavumCandidatoId || null,
        matched_source_id: null,
        extracted_release: null,
        http_status: null,
        size_bytes: null,
        elapsed_ms: 0,
        status: 'error',
        error: error instanceof Error ? error.message : 'Candidate probe request failed.',
      });
    } finally {
      setSondeandoCandidata(false);
    }
  };

  const describirFuenteSumas = (fons: DownloadSource): string => {
    if (fons.checksums_url) return fons.checksums_url;
    if (fons.checksum_suffix) return `Per-artifact sidecar suffix (${fons.checksum_suffix})`;
    if (
      fons.format === 'fedora-artifacts' ||
      fons.format === 'alpine-releases' ||
      fons.format === 'arch-releases' ||
      fons.format === 'checksum-index' ||
      fons.format === 'publisher-metalink'
    ) {
      return 'Embedded inside upstream index metadata';
    }
    return 'None declared (HTTP reachability only)';
  };

  const variantesVisibles = useMemo(() => {
    if (!resultadoCodexActivo) return [];
    if (!soloVariantesNuevas) return resultadoCodexActivo.variants;
    return resultadoCodexActivo.variants.filter(
      (v) => !v.already_in_catalog && !urlsCatalogoVivo.has(v.original_url.trim().toLowerCase()),
    );
  }, [resultadoCodexActivo, soloVariantesNuevas, urlsCatalogoVivo]);

  return (
    <div className="space-y-6">
      {/* Cabecera con emblema oficial Blue Hibou y acciones principales */}
      <section className="border-b border-[#D7DFD8] pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-start gap-4">
            <img
              src="/assets/blue-hibou.svg"
              alt="Blue Hibou shield — AUX crawler and deployment operations"
              width={52}
              height={52}
              referrerPolicy="no-referrer"
              className="hidden h-13 w-13 shrink-0 object-contain sm:block"
            />
            <div>
              <p className="text-xs font-medium text-[#53645B]">
                {editionMode === 'standalone'
                  ? `${PHAROS_ASK_JEEVES.dominio} · Ask-Jeeves Crawler #01 · AUX ${catalogVersion}`
                  : `AUX ${catalogVersion} · Full Catalog Crawler · Variant Discovery · Avatar Weekly Sync`}
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em] text-[#17261F] sm:text-3xl">
                {editionMode === 'standalone'
                  ? 'Ask-Jeeves Crawler #01 — AI Universal OS & Media Discovery & iPXE CookMaster'
                  : 'Full Catalog Crawler & Variant Discovery Studio'}
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-[#53645B]">
                Sweep all <strong className="font-semibold text-[#17261F]">{entries.length}</strong> resources across{' '}
                <strong className="font-semibold text-[#17261F]">{totalFamiliasCatalogo}</strong> OS &amp; tool
                families — Linux distros, BSD, rescue &amp; disk tools, hypervisors, routers, netboot iPXE menus,
                Windows &amp; macOS — discovering sibling variants automatically.
              </p>
              {weeklyProposal && (
                <p className="mt-1.5 text-xs text-[#28523D]">
                  <span className="font-semibold">Saturday sync ({weeklyProposal.timestamp}):</span>{' '}
                  {weeklyProposal.updated_count} release(s) updated · +{weeklyProposal.added_count} verified entries
                  merged ({weeklyProposal.version}).{' '}
                  <button
                    type="button"
                    onClick={() => cambiarTabula('proposal')}
                    data-testid="open-weekly-proposal-link"
                    className="font-semibold underline underline-offset-2 hover:text-[#17261F]"
                  >
                    Review diff or import next proposal
                  </button>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="share-view-button"
              onClick={async () => {
                const url = construirUrlCompartible();
                setPanelCompartirAbierto((prev) => !prev);
                const ok = await copyToClipboard(url);
                if (ok) {
                  setEnlaceCompartidoCopiado(true);
                  setTimeout(() => setEnlaceCompartidoCopiado(false), 2200);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D] whitespace-nowrap shrink-0"
            >
              {enlaceCompartidoCopiado ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#1F6A44]" aria-hidden="true" />
                  Link Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Share View
                </>
              )}
            </button>

            {(pharosCatalogo.rastreados > 0 || Object.keys(fructusPorFons).length > 0) && (
              <button
                type="button"
                onClick={manejarExportarInformeBarrido}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Sweep Report
              </button>
            )}

            {barridoMasivoActivo ? (
              <button
                type="button"
                onClick={detenerBarridoMasivo}
                data-testid="stop-catalog-sweep"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#991B1B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#7F1D1D] whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Stop Sweep ({progresoBarrido.completados}/{progresoBarrido.total})
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={entradasEnCurso.size > 0 || entradasFiltradas.length === 0}
                  onClick={manejarBarridoFiltrado}
                  data-testid="crawl-filtered-batch"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-2 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Crawl Top {Math.min(12, entradasFiltradas.length)} Filtered
                </button>
                <button
                  type="button"
                  disabled={entradasEnCurso.size > 0}
                  onClick={manejarBarridoCompleto}
                  data-testid="crawl-all-catalog"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Crawl All {entries.length} Resources
                </button>
              </>
            )}
          </div>
        </div>

        {/* Barra compacta de enlace compartible para visualizar esta vista exacta */}
        {panelCompartirAbierto && (
          <div
            data-testid="share-view-bar"
            className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-[#C6D8CC] bg-[#F3F8F4] px-3.5 py-2.5 text-xs"
          >
            <span className="font-medium text-[#17261F] whitespace-nowrap">Shareable View Link:</span>
            <input
              type="text"
              readOnly
              aria-label="Shareable view URL"
              value={construirUrlCompartible()}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-[220px] flex-1 rounded border border-[#C6D1C8] bg-white px-2.5 py-1 font-mono text-[11px] text-[#17261F]"
            />
            <button
              type="button"
              onClick={async () => {
                const ok = await copyToClipboard(construirUrlCompartible());
                if (ok) {
                  setEnlaceCompartidoCopiado(true);
                  setTimeout(() => setEnlaceCompartidoCopiado(false), 2200);
                }
              }}
              className="inline-flex items-center gap-1 rounded bg-[#28523D] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E3F2E]"
            >
              {enlaceCompartidoCopiado ? (
                <>
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  Copy Link
                </>
              )}
            </button>
            <button
              type="button"
              aria-label="Close share bar"
              onClick={() => setPanelCompartirAbierto(false)}
              className="rounded p-1 text-[#53645B] hover:bg-white hover:text-[#17261F]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Franja de 4 indicadores clave (KPIs) */}
        <div className="mt-5 grid grid-cols-2 gap-5 border-t border-[#E4EAE5] pt-5 lg:grid-cols-4">
          <div>
            <p className="text-xs font-medium text-[#53645B]">Catalog Resources</p>
            <p
              className="mt-1 font-mono text-2xl font-semibold text-[#17261F] tabular-nums"
              data-testid="catalog-total-kpi"
            >
              {entries.length}
            </p>
            <p className="mt-0.5 text-xs text-[#53645B] tabular-nums" data-testid="catalog-families-kpi">
              {totalFamiliasCatalogo} OS &amp; tool families
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">Resources Crawled</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#1F6A44] tabular-nums">
              {pharosCatalogo.rastreados} / {entries.length}
            </p>
            <p className="mt-0.5 text-xs text-[#53645B] tabular-nums">
              {pharosCatalogo.alcanzables} reachable · {pharosCatalogo.incidencias} issues
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">Variants Discovered</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#C26D42] tabular-nums">
              {pharosCatalogo.totalVariantes}
            </p>
            <p className="mt-0.5 text-xs text-[#53645B] tabular-nums">
              {pharosCatalogo.nuevasVariantes} new (not yet in catalog)
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#53645B]">Declared Sources</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#3B4A82] tabular-nums">
              {bundle.download_sources.length}
            </p>
            <p className="mt-0.5 text-xs text-[#53645B] tabular-nums">
              {bundle.download_slots.length} slots · {LOGOS_GRADUS[gradusActivo].codigo} active
            </p>
          </div>
        </div>

        {/* Barra de progreso en tiempo real durante un barrido masivo */}
        {progresoBarrido.total > 1 && (barridoMasivoActivo || progresoBarrido.completados > 0) && (
          <div className="mt-4 rounded-md border border-[#D7DFD8] bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-[#17261F]">
                {barridoMasivoActivo ? 'Sweeping catalog resources & scanning sibling indexes…' : 'Last batch sweep progress'}
              </span>
              <span className="font-mono text-[#28523D] tabular-nums">
                {progresoBarrido.completados} / {progresoBarrido.total} (
                {Math.round((progresoBarrido.completados / Math.max(1, progresoBarrido.total)) * 100)}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E8EDE9]">
              <div
                className="h-full bg-[#28523D] transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.round((progresoBarrido.completados / Math.max(1, progresoBarrido.total)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Subnavegación del estudio de rastreo */}
      <div className="inline-flex flex-wrap gap-1 rounded-md bg-[#EEF2EE] p-1" role="tablist" aria-label="Crawler sections">
        {(
          [
            ['catalog', `Catalog Crawler (${entries.length})`],
            ['ai', 'AI Engine'],
            ['registry', 'Crawl & Menu Registry'],
            ['proposal', `Weekly Sync (${weeklyProposal?.timestamp || 'v8'})`],
            ['sources', `Sources (${bundle.download_sources.length})`],
            ['repair', 'URL Repair'],
            ['policy', 'Levels & Precautions'],
            ['publish', 'Publish & API'],
          ] as const
        ).map(([tabId, rotulo]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            data-testid={`crawler-tab-${tabId}`}
            aria-selected={tabulaActiva === tabId}
            onClick={() => cambiarTabula(tabId)}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tabulaActiva === tabId
                ? 'bg-white text-[#17261F] shadow-xs'
                : 'text-[#53645B] hover:text-[#17261F]'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {errorLote && (
        <div role="alert" className="rounded-md border border-[#E5BCB5] bg-[#FFF5F3] px-4 py-3 text-xs text-[#8C2D1F]">
          {errorLote}
        </div>
      )}

      {avisoAplicado && (
        <div role="status" className="rounded-md border border-[#C6DFCD] bg-[#F3FAF5] px-4 py-3 text-xs font-medium text-[#1D4D33]">
          {avisoAplicado}
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA IA: MOTOR IA BASADO EN EL CATÁLOGO ASK-JEEVES                 */}
      {/* ===================================================================== */}
      {tabulaActiva === 'ai' && (
        <AskJeevesAiPanel
          catalogVersion={catalogVersion}
          totalResources={entries.length}
          totalFamilies={totalFamiliasCatalogo}
          onInspectAndCrawlEntry={(entryId) => {
            setCodexSeleccionadoId(entryId);
            setFiltroCategoriaCatalogo('all');
            setFiltroFamiliaCatalogo('all');
            setFiltroEstadoCatalogo('all');
            setConsultaCatalogo('');
            cambiarTabula('catalog');
          }}
          onOpenUrlInRepair={(urlObjetivo) => {
            setNexusCandidato(urlObjetivo);
            cambiarTabula('repair');
          }}
          onApplySuggestedFilter={(filtro) => {
            setFiltroCategoriaCatalogo(filtro.category);
            setFiltroFamiliaCatalogo(
              filtro.family !== 'all' && entries.some((e) => e.family === filtro.family)
                ? filtro.family
                : 'all',
            );
            setFiltroEstadoCatalogo('all');
            setConsultaCatalogo(filtro.search_query || '');
            cambiarTabula('catalog');
          }}
          onSaveCookedRecipe={onAddRecipe}
        />
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 1B: PROPUESTA SEMANAL DE AVATAR (`aux-catalog-v8`)            */}
      {/* ===================================================================== */}
      {tabulaActiva === 'proposal' && (
        <WeeklyProposalPanel
          entries={entries}
          recipes={recipes}
          activeProposal={weeklyProposal}
          onApplyProposal={onApplyWeeklyProposal}
          onExportCatalog={onExportCatalog}
          onInspectEntry={(entryId) => {
            setCodexSeleccionadoId(entryId);
            setFiltroCategoriaCatalogo('all');
            setFiltroFamiliaCatalogo('all');
            setFiltroEstadoCatalogo('all');
            setConsultaCatalogo('');
            cambiarTabula('catalog');
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 5: PUBLICACIÓN INDEPENDIENTE Y API (`aux.ask-jeeves.pro`)     */}
      {/* ===================================================================== */}
      {tabulaActiva === 'publish' && (
        <AskJeevesPublishPanel
          catalogVersion={catalogVersion}
          totalResources={entries.length}
          totalFamilies={totalFamiliasCatalogo}
          declaredSources={bundle.download_sources.length}
          declaredSlots={bundle.download_slots.length}
          editionMode={editionMode}
          onChangeEditionMode={onChangeEditionMode}
          onExportCatalog={onExportCatalog}
        />
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 1: BARRIDO COMPLETO DEL CATÁLOGO (685+ RECURSOS + VARIANTES)  */}
      {/* ===================================================================== */}
      {tabulaActiva === 'catalog' && (
        <div className="space-y-4">
          {/* Controles de profundidad C:9-8, descubrimiento de variantes y filtros */}
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <span className="text-xs font-semibold text-[#17261F]">Crawler Depth (C:9-8):</span>
                <div
                  className="grid w-full grid-cols-2 gap-1 rounded-md bg-[#EEF2EE] p-1 sm:inline-flex sm:w-auto sm:gap-0"
                  role="group"
                  aria-label="Catalog crawler depth level"
                >
                  {([0, 1, 2, 3] as CrawlerLevel[]).map((gradus) => (
                    <button
                      key={gradus}
                      type="button"
                      onClick={() => setGradusActivo(gradus)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        gradusActivo === gradus
                          ? 'bg-white text-[#17261F] shadow-xs'
                          : 'text-[#53645B] hover:text-[#17261F]'
                      }`}
                    >
                      <span className="font-mono">{LOGOS_GRADUS[gradus].codigo}</span> · {LOGOS_GRADUS[gradus].rotulo.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#17261F]">
                <input
                  type="checkbox"
                  checked={descubrirVariantesActivo}
                  onChange={(evento) => setDescubrirVariantesActivo(evento.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#9CB0A2] accent-[#28523D]"
                />
                Discover sibling variants &amp; SHA256SUMS (C:2 / C:3)
              </label>
            </div>

            {/* Selector de ecosistema para filtrar distros Linux, herramientas, BSD, servidores, iPXE y Win/Mac */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8EDE9] pt-3">
              <div
                className="flex flex-wrap gap-1 rounded-md bg-[#EEF2EE] p-1"
                role="group"
                aria-label="Filter by distro and tool category"
              >
                {CATEGORIAS_ECOSISTEMA.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`cat-filter-${cat.id}`}
                    onClick={() => {
                      setFiltroCategoriaCatalogo(cat.id);
                      setFiltroFamiliaCatalogo('all');
                    }}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                      filtroCategoriaCatalogo === cat.id
                        ? 'bg-white text-[#17261F] shadow-xs'
                        : 'text-[#53645B] hover:text-[#17261F]'
                    }`}
                  >
                    {cat.rotulo} ({conteosCategoria[cat.id]})
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setOrdenDiverso((prev) => !prev)}
                className="rounded border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1 text-[11px] font-medium text-[#394A41] hover:border-[#28523D] whitespace-nowrap shrink-0"
              >
                Order: {ordenDiverso ? 'Diverse by family' : 'Catalog seed'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[#E8EDE9] pt-3 md:grid-cols-12">
              <div className="md:col-span-5">
                <label htmlFor="catalog-crawler-search" className="sr-only">
                  Search all catalog resources
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7C72]"
                    aria-hidden="true"
                  />
                  <input
                    id="catalog-crawler-search"
                    type="search"
                    value={consultaCatalogo}
                    onChange={(evento) => setConsultaCatalogo(evento.target.value)}
                    placeholder={`Filter ${entries.length} resources by ID, distro, arch, or host...`}
                    className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] py-2 pl-9 pr-3 text-sm text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-4">
                <label htmlFor="catalog-family-filter" className="sr-only">
                  Filter by OS family
                </label>
                <select
                  id="catalog-family-filter"
                  value={filtroFamiliaCatalogo}
                  onChange={(evento) => setFiltroFamiliaCatalogo(evento.target.value)}
                  className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                >
                  <option value="all">
                    All families ({familiasCatalogo.length} · {conteosCategoria[filtroCategoriaCatalogo]} resources)
                  </option>
                  {familiasCatalogo.map(([familia, cantidad]) => (
                    <option key={familia} value={familia}>
                      {familia} ({cantidad})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label htmlFor="catalog-status-filter" className="sr-only">
                  Filter by sweep status
                </label>
                <select
                  id="catalog-status-filter"
                  value={filtroEstadoCatalogo}
                  onChange={(evento) => setFiltroEstadoCatalogo(evento.target.value as FiltroEstadoBarrido)}
                  className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  <option value="pending">Not crawled yet</option>
                  <option value="reachable">Reachable (2xx)</option>
                  <option value="with-variants">With discovered variants</option>
                  <option value="issues">Missing / HTML / Error</option>
                </select>
              </div>
            </div>
          </div>

          {/* Panel dividido: Lista de los 367+ recursos (izquierda) + Inspector de variantes (derecha) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Izquierda: Inventario completo de recursos */}
            <div className="rounded-lg border border-[#D7DFD8] bg-white lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#E4EAE5] px-4 py-3 text-xs text-[#53645B] tabular-nums">
                <span className="font-semibold text-[#17261F]">
                  Catalog Resources ({entradasFiltradas.length})
                </span>
                <span>Click to inspect · Crawl live</span>
              </div>

              {entradasFiltradas.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#53645B]">
                  No catalog resources match your filter.
                </div>
              ) : (
                <>
                  <div className="max-h-[650px] divide-y divide-[#EDF1EE] overflow-y-auto">
                    {entradasVisibles.map((codex) => {
                      const resultado = resultadosCatalogo[codex.id];
                      const enCurso = entradasEnCurso.has(codex.id);
                      const seleccionado = codexActivo?.id === codex.id;
                      const esNuevaLocal = codex.identity.startsWith('discovered-');
                      return (
                        <div
                          key={codex.id}
                          className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                            seleccionado ? 'bg-[#ECF3EE]' : 'hover:bg-[#F7F9F7]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setCodexSeleccionadoId(codex.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate font-mono text-xs font-semibold text-[#17261F]">
                              {codex.id}
                              {esNuevaLocal && (
                                <span className="ml-1.5 font-sans text-[10px] font-semibold text-[#1F6A44]">
                                  [added]
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[#53645B]">
                              {codex.family} · {codex.release || 'latest'} · {codex.architecture}
                            </p>
                            {resultado && (
                              <p
                                className={`mt-1 text-[11px] font-medium tabular-nums ${
                                  resultado.status === 'reachable'
                                    ? 'text-[#1F6A44]'
                                    : resultado.status === 'dry-run'
                                      ? 'text-[#3B4A82]'
                                      : 'text-[#991B1B]'
                                }`}
                              >
                                {resultado.status === 'reachable'
                                  ? `HTTP ${resultado.http_status} · ${resultado.variants.length} variant(s) · ${resultado.elapsed_ms} ms`
                                  : resultado.status === 'dry-run'
                                    ? 'Dry-run (C:0)'
                                    : `${resultado.status} (${resultado.http_status ?? 'err'}) · ${resultado.elapsed_ms} ms`}
                              </p>
                            )}
                          </button>

                          {!esNuevaLocal && (
                            <button
                              type="button"
                              disabled={enCurso || barridoMasivoActivo}
                              aria-label={`Crawl resource ${codex.id}`}
                              onClick={() => {
                                setCodexSeleccionadoId(codex.id);
                                void ejecutarBarridoCatalogo([codex.id]);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D] disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              {enCurso ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Play className="h-3 w-3" aria-hidden="true" />
                              )}
                              Crawl
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {entradasFiltradas.length > limiteFilasVisibles && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4EAE5] bg-[#FAFBF9] px-3 py-2.5 text-xs">
                      <span className="font-mono text-[11px] text-[#53645B] tabular-nums">
                        Showing {entradasVisibles.length.toLocaleString('en-US')} of{' '}
                        {entradasFiltradas.length.toLocaleString('en-US')} matching resources
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          data-testid="crawler-load-more-rows"
                          onClick={() =>
                            setLimiteFilasVisibles((prev) =>
                              Math.min(entradasFiltradas.length, prev + pasoPaginacionFilas),
                            )
                          }
                          className="rounded border border-[#C6D1C8] bg-white px-2.5 py-1 font-medium text-[#28523D] hover:border-[#28523D]"
                        >
                          Load +{Math.min(pasoPaginacionFilas, entradasFiltradas.length - limiteFilasVisibles)} more
                        </button>
                        {entradasFiltradas.length <= 1000 && (
                          <button
                            type="button"
                            onClick={() => setLimiteFilasVisibles(entradasFiltradas.length)}
                            className="font-medium text-[#53645B] hover:text-[#17261F] hover:underline"
                          >
                            Show all ({entradasFiltradas.length.toLocaleString('en-US')})
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Derecha: Inspector del recurso seleccionado y tabla de variantes descubiertas */}
            <div className="space-y-5 lg:col-span-7">
              {codexActivo && (
                <section
                  aria-label={`Catalog crawler inspector for ${codexActivo.id}`}
                  className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE5] pb-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs text-[#3B4A82]">
                        {codexActivo.family} · {codexActivo.release || 'latest'} · {codexActivo.architecture} ·{' '}
                        {codexActivo.artifact_type}
                      </p>
                      <h2 className="mt-1 font-mono text-lg font-bold text-[#17261F]">{codexActivo.id}</h2>
                      <a
                        href={codexActivo.original_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex max-w-full items-center gap-1 break-all font-mono text-xs text-[#28523D] hover:underline"
                      >
                        {codexActivo.original_url}
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>

                    {!codexActivo.identity.startsWith('discovered-') && (
                      <button
                        type="button"
                        disabled={entradasEnCurso.has(codexActivo.id) || barridoMasivoActivo}
                        onClick={() => void ejecutarBarridoCatalogo([codexActivo.id])}
                        data-testid="crawl-selected-entry"
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {entradasEnCurso.has(codexActivo.id) ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Crawl &amp; Find Variants ({LOGOS_GRADUS[gradusActivo].codigo})
                      </button>
                    )}
                  </div>

                  {/* Metadatos del recurso e índice padre */}
                  <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="font-medium text-[#53645B]">Declared Source Index</dt>
                      <dd className="mt-1 font-mono text-[#17261F] break-all">
                        {codexActivo.source_index || 'Derived automatically from parent directory'}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[#53645B]">Seed Audit &amp; Checksum</dt>
                      <dd className="mt-1 font-mono text-[#17261F]">
                        {codexActivo.audit.status} ·{' '}
                        {codexActivo.sha256
                          ? `${codexActivo.sha256.slice(0, 14)}…`
                          : 'No seed SHA-256'}
                      </dd>
                    </div>
                  </dl>

                  {/* Resultado del barrido en vivo */}
                  <div className="border-t border-[#E4EAE5] pt-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#17261F]">
                        Live Probe &amp; Discovered Sibling Variants
                      </h3>
                      {resultadoCodexActivo && resultadoCodexActivo.variants.length > 0 && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#53645B]">
                          <input
                            type="checkbox"
                            checked={soloVariantesNuevas}
                            onChange={(evento) => setSoloVariantesNuevas(evento.target.checked)}
                            className="h-3.5 w-3.5 rounded border-[#9CB0A2] accent-[#28523D]"
                          />
                          Show new variants only
                        </label>
                      )}
                    </div>

                    {!resultadoCodexActivo ? (
                      <div className="rounded-md border border-dashed border-[#C6D1C8] bg-[#FAFBF9] p-5 text-center">
                        <p className="text-xs font-medium text-[#17261F]">
                          No live crawl executed for <code className="font-mono">{codexActivo.id}</code> yet.
                        </p>
                        <p className="mt-1 text-xs text-[#53645B]">
                          Click <strong>Crawl &amp; Find Variants ({LOGOS_GRADUS[gradusActivo].codigo})</strong> to probe
                          this resource, scan its upstream parent directory or release API, and uncover sibling
                          architectures, editions, newer releases, and SHA-256 manifests.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4" data-testid="catalog-sweep-result">
                        <div
                          className={`rounded-md border px-3.5 py-2.5 text-xs ${
                            resultadoCodexActivo.status === 'reachable'
                              ? 'border-[#C6DFCD] bg-[#F3FAF5] text-[#1D4D33]'
                              : resultadoCodexActivo.status === 'dry-run'
                                ? 'border-[#D5DCE6] bg-[#F5F8FC] text-[#283B5C]'
                                : 'border-[#E5BCB5] bg-[#FFF5F3] text-[#8C2D1F]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                            <span>{resultadoCodexActivo.summary}</span>
                            <span className="font-mono tabular-nums">
                              C:{resultadoCodexActivo.level} · {resultadoCodexActivo.elapsed_ms} ms
                            </span>
                          </div>
                        </div>

                        <dl className="grid grid-cols-2 gap-3 rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-3 text-xs sm:grid-cols-4">
                          <div>
                            <dt className="text-[#53645B]">HTTP Status</dt>
                            <dd className="mt-0.5 font-mono font-semibold text-[#17261F] tabular-nums">
                              {resultadoCodexActivo.http_status ?? '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#53645B]">Payload Size</dt>
                            <dd className="mt-0.5 font-mono font-semibold text-[#17261F] tabular-nums">
                              {formatBytes(resultadoCodexActivo.size_bytes)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#53645B]">Index Links</dt>
                            <dd className="mt-0.5 font-mono font-semibold text-[#17261F] tabular-nums">
                              {resultadoCodexActivo.index_links_scanned}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#53645B]">SHA256SUMS</dt>
                            <dd className="mt-0.5 font-mono font-semibold text-[#17261F] tabular-nums">
                              {resultadoCodexActivo.checksums_found}
                            </dd>
                          </div>
                        </dl>

                        {resultadoCodexActivo.index_url && (
                          <p className="text-[11px] text-[#53645B] break-all">
                            Scanned parent index:{' '}
                            <a
                              href={resultadoCodexActivo.index_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-mono text-[#28523D] hover:underline"
                            >
                              {resultadoCodexActivo.index_url}
                            </a>
                          </p>
                        )}

                        {variantesVisibles.length === 0 ? (
                          <p className="rounded-md border border-[#E4EAE5] bg-[#FAFBF9] px-4 py-3 text-xs text-[#53645B]">
                            No additional sibling variants were listed in the scanned upstream index for this resource.
                          </p>
                        ) : (
                          <div className="overflow-x-auto" data-testid="discovered-variants-table">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-[#D7DFD8] text-[11px] font-semibold text-[#53645B] uppercase">
                                  <th className="py-2 pr-3">Discovered Variant</th>
                                  <th className="py-2 px-2">Kind</th>
                                  <th className="py-2 px-2">Arch / Edition</th>
                                  <th className="py-2 px-2">SHA-256</th>
                                  <th className="py-2 pl-2 text-right">Catalog</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#EDF1EE]">
                                {variantesVisibles.map((variante) => {
                                  const yaEnVivo =
                                    variante.already_in_catalog ||
                                    urlsCatalogoVivo.has(variante.original_url.trim().toLowerCase());
                                  const metaClase = ETIQUETAS_MORPHE[variante.kind];
                                  return (
                                    <tr key={variante.original_url}>
                                      <td className="py-2.5 pr-3">
                                        <a
                                          href={variante.original_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="font-mono font-medium text-[#28523D] hover:underline break-all"
                                        >
                                          {variante.filename}
                                        </a>
                                        <p className="mt-0.5 text-[11px] text-[#607268] tabular-nums">
                                          rel: {variante.release}
                                          {variante.size_bytes ? ` · ${formatBytes(variante.size_bytes)}` : ''}
                                          {variante.http_status ? ` · HEAD ${variante.http_status}` : ''}
                                        </p>
                                      </td>
                                      <td className={`py-2.5 px-2 whitespace-nowrap ${metaClase.tono}`}>
                                        {metaClase.rotulo}
                                      </td>
                                      <td className="py-2.5 px-2 text-[#53645B] whitespace-nowrap">
                                        <span className="font-mono text-[#17261F]">{variante.architecture}</span> ·{' '}
                                        {variante.edition}
                                      </td>
                                      <td className="py-2.5 px-2 font-mono text-[11px] text-[#53645B] whitespace-nowrap">
                                        {variante.sha256 ? `${variante.sha256.slice(0, 12)}…` : '—'}
                                      </td>
                                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                                        {yaEnVivo ? (
                                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1F6A44]">
                                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                            In Catalog
                                          </span>
                                        ) : variante.kind === 'checksum-manifest' ? (
                                          <span className="text-[11px] text-[#6B7C72]">Manifest</span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => onAddDiscoveredVariant(codexActivo, variante)}
                                            data-testid="add-variant-btn"
                                            className="inline-flex items-center gap-1 rounded border border-[#28523D] bg-[#F3F8F5] px-2.5 py-1 text-[11px] font-medium text-[#1E3F2E] hover:bg-[#28523D] hover:text-white whitespace-nowrap"
                                          >
                                            <Plus className="h-3 w-3" aria-hidden="true" />
                                            Add to Catalog
                                          </button>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 2: FUENTES DECLARADAS (46 SOURCES / 71 SLOTS)                */}
      {/* ===================================================================== */}
      {tabulaActiva === 'sources' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <span className="text-xs font-semibold text-[#17261F]">Crawler Depth (C:9-8):</span>
                <div
                  className="grid w-full grid-cols-2 gap-1 rounded-md bg-[#EEF2EE] p-1 sm:inline-flex sm:w-auto sm:gap-0"
                  role="group"
                  aria-label="Declared sources depth level"
                >
                  {([0, 1, 2, 3] as CrawlerLevel[]).map((gradus) => (
                    <button
                      key={gradus}
                      type="button"
                      onClick={() => setGradusActivo(gradus)}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        gradusActivo === gradus
                          ? 'bg-white text-[#17261F] shadow-xs'
                          : 'text-[#53645B] hover:text-[#17261F]'
                      }`}
                    >
                      <span className="font-mono">{LOGOS_GRADUS[gradus].codigo}</span> · {LOGOS_GRADUS[gradus].rotulo.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={cursusFuentesActivos.size > 0 || fontesFiltradas.length === 0}
                onClick={() => {
                  const lote = fontesFiltradas.slice(0, 6).map((f) => f.id);
                  if (lote.length > 0) {
                    setFonsSeleccionadoId(lote[0]);
                    void ejecutarRastreoFuentes(lote);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {cursusFuentesActivos.size > 0 ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Crawl Top {Math.min(6, fontesFiltradas.length)} Sources
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[#E8EDE9] pt-3 md:grid-cols-12">
              <div className="md:col-span-7">
                <label htmlFor="crawler-search" className="sr-only">
                  Search download sources and slots
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7C72]"
                    aria-hidden="true"
                  />
                  <input
                    id="crawler-search"
                    type="search"
                    value={consultaFuentes}
                    onChange={(evento) => setConsultaFuentes(evento.target.value)}
                    placeholder={`Filter ${bundle.download_sources.length} declared sources by ID, host, distro, or slot...`}
                    className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] py-2 pl-9 pr-3 text-sm text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-5">
                <label htmlFor="format-filter" className="sr-only">
                  Filter by adapter format
                </label>
                <select
                  id="format-filter"
                  value={filtroFormato}
                  onChange={(evento) => setFiltroFormato(evento.target.value)}
                  className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                >
                  <option value="all">All adapter formats ({bundle.download_sources.length})</option>
                  {formatosDisponibles.map(([formato, cantidad]) => (
                    <option key={formato} value={formato}>
                      {formato} ({cantidad})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-lg border border-[#D7DFD8] bg-white lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#E4EAE5] px-4 py-3 text-xs text-[#53645B] tabular-nums">
                <span className="font-semibold text-[#17261F]">
                  Declared Sources ({fontesFiltradas.length})
                </span>
                <span>Click to inspect · Run live</span>
              </div>

              {fontesFiltradas.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#53645B]">
                  No download sources match your filter.
                </div>
              ) : (
                <div className="max-h-[640px] divide-y divide-[#EDF1EE] overflow-y-auto">
                  {fontesFiltradas.map((fons) => {
                    const cava = cavaPorFons.get(fons.id) || [];
                    const corrida = fructusPorFons[fons.id];
                    const enEjecucion = cursusFuentesActivos.has(fons.id);
                    const estaSeleccionado = fonsActivo?.id === fons.id;
                    return (
                      <div
                        key={fons.id}
                        className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                          estaSeleccionado ? 'bg-[#ECF3EE]' : 'hover:bg-[#F7F9F7]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setFonsSeleccionadoId(fons.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate font-mono text-xs font-semibold text-[#17261F]">{fons.id}</p>
                          <p className="mt-0.5 truncate text-[11px] text-[#53645B] tabular-nums">
                            {fons.format} · {cava.length} {cava.length === 1 ? 'slot' : 'slots'} ·{' '}
                            {fons.allowed_hosts[0]}
                          </p>
                          {corrida && (
                            <p
                              className={`mt-1 text-[11px] font-medium tabular-nums ${
                                corrida.status === 'ok'
                                  ? 'text-[#1F6A44]'
                                  : corrida.status === 'error'
                                    ? 'text-[#991B1B]'
                                    : 'text-[#3B4A82]'
                              }`}
                            >
                              {corrida.status === 'ok'
                                ? `Resolved ${corrida.artifacts.length} · ${corrida.elapsed_ms} ms`
                                : corrida.status === 'dry-run'
                                  ? 'Dry-run (C:0)'
                                  : corrida.status === 'partial'
                                    ? `Partial (${corrida.artifacts.length}) · ${corrida.elapsed_ms} ms`
                                    : `Error · ${corrida.elapsed_ms} ms`}
                            </p>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={enEjecucion}
                          aria-label={`Run crawler for ${fons.id}`}
                          onClick={() => {
                            setFonsSeleccionadoId(fons.id);
                            void ejecutarRastreoFuentes([fons.id]);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:text-[#28523D] disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {enEjecucion ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Play className="h-3 w-3" aria-hidden="true" />
                          )}
                          Run
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-5 lg:col-span-7">
              {fonsActivo && (
                <section
                  aria-label={`Crawler inspector for ${fonsActivo.id}`}
                  className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE5] pb-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs text-[#3B4A82]">
                        adapter: {fonsActivo.format} · {cavaActivas.length} declared slot(s)
                      </p>
                      <h2 className="mt-1 font-mono text-lg font-bold text-[#17261F]">{fonsActivo.id}</h2>
                      <a
                        href={fonsActivo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex max-w-full items-center gap-1 break-all font-mono text-xs text-[#28523D] hover:underline"
                      >
                        {fonsActivo.url}
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>

                    <button
                      type="button"
                      disabled={cursusFuentesActivos.has(fonsActivo.id)}
                      onClick={() => void ejecutarRastreoFuentes([fonsActivo.id])}
                      data-testid="run-selected-crawler"
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {cursusFuentesActivos.has(fonsActivo.id) ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Run Crawler ({LOGOS_GRADUS[gradusActivo].codigo})
                    </button>
                  </div>

                  <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="font-medium text-[#53645B]">Allowed Hosts (Allowlist)</dt>
                      <dd className="mt-1 font-mono text-[#17261F] break-words">
                        {[
                          ...fonsActivo.allowed_hosts,
                          ...(fonsActivo.mirror_redirect_origins || []),
                        ].join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-medium text-[#53645B]">Official Checksums Source</dt>
                      <dd className="mt-1 font-mono text-[#17261F] break-all">
                        {describirFuenteSumas(fonsActivo)}
                      </dd>
                    </div>
                  </dl>

                  <div className="border-t border-[#E4EAE5] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#17261F]">Live Crawl Result &amp; HTTP Trace</h3>
                      {fructusActivo && fructusActivo.artifacts.length > 0 && (
                        <button
                          type="button"
                          onClick={manejarAplicarActivosFuente}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-[#F3F8F5] px-3 py-1.5 text-xs font-medium text-[#1E3F2E] hover:bg-[#28523D] hover:text-white whitespace-nowrap shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Apply {fructusActivo.artifacts.length} to Catalog
                        </button>
                      )}
                    </div>

                    {!fructusActivo ? (
                      <div className="mt-3 rounded-md border border-dashed border-[#C6D1C8] bg-[#FAFBF9] p-5 text-center">
                        <p className="text-xs font-medium text-[#17261F]">
                          No live crawl executed for <code className="font-mono">{fonsActivo.id}</code> in this session yet.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-4" data-testid="crawler-result-panel">
                        <div
                          className={`rounded-md border px-3.5 py-2.5 text-xs ${
                            fructusActivo.status === 'ok'
                              ? 'border-[#C6DFCD] bg-[#F3FAF5] text-[#1D4D33]'
                              : fructusActivo.status === 'error'
                                ? 'border-[#E5BCB5] bg-[#FFF5F3] text-[#8C2D1F]'
                                : 'border-[#D5DCE6] bg-[#F5F8FC] text-[#283B5C]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                            <span>{fructusActivo.summary}</span>
                            <span className="font-mono tabular-nums">
                              C:{fructusActivo.level} · {fructusActivo.elapsed_ms} ms
                            </span>
                          </div>
                        </div>

                        <ol className="divide-y divide-[#EAEFEA] rounded-md border border-[#DDE4DE] bg-[#FAFBF9]">
                          {fructusActivo.trace.map((paso, indice) => (
                            <li key={indice} className="px-3.5 py-2.5 text-xs">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-medium text-[#17261F]">
                                  <span className="mr-2 font-mono text-[11px] text-[#3B4A82]">{paso.method}</span>
                                  {paso.step}
                                </span>
                                <span className="font-mono text-[11px] text-[#53645B] tabular-nums">
                                  {paso.http_status ? `HTTP ${paso.http_status}` : paso.status} · {paso.elapsed_ms} ms
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] text-[#53645B]">{paso.detail}</p>
                            </li>
                          ))}
                        </ol>

                        {fructusActivo.artifacts.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-[#D7DFD8] text-[11px] font-semibold text-[#53645B] uppercase">
                                  <th className="py-2 pr-3">Slot / Artifact</th>
                                  <th className="py-2 px-2">Release</th>
                                  <th className="py-2 px-2 text-right">Size</th>
                                  <th className="py-2 pl-2">Official SHA-256</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#EDF1EE]">
                                {fructusActivo.artifacts.map((artefacto, indice) => (
                                  <tr key={`${artefacto.original_url}-${indice}`}>
                                    <td className="py-2 pr-3">
                                      <a
                                        href={artefacto.original_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-mono font-medium text-[#28523D] hover:underline break-all"
                                      >
                                        {artefacto.filename}
                                      </a>
                                      <p className="text-[11px] text-[#607268]">
                                        {artefacto.slot_id || 'source-pattern'} · {artefacto.family} · {artefacto.architecture}
                                        {artefacto.http_status ? ` · HEAD ${artefacto.http_status}` : ''}
                                      </p>
                                    </td>
                                    <td className="py-2 px-2 font-mono text-[#17261F] whitespace-nowrap">
                                      {artefacto.release}
                                    </td>
                                    <td className="py-2 px-2 text-right font-mono text-[#53645B] tabular-nums whitespace-nowrap">
                                      {formatBytes(artefacto.size_bytes)}
                                    </td>
                                    <td className="py-2 pl-2 font-mono text-[11px] text-[#53645B] whitespace-nowrap">
                                      {artefacto.sha256 ? `${artefacto.sha256.slice(0, 14)}…${artefacto.sha256.slice(-6)}` : 'Unpublished'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {cavaActivas.length > 0 && (
                    <div className="border-t border-[#E4EAE5] pt-4">
                      <h3 className="text-sm font-semibold text-[#17261F]">
                        Declared Download Slots ({cavaActivas.length})
                      </h3>
                      <div className="mt-2.5 overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#D7DFD8] text-[11px] font-semibold text-[#53645B] uppercase">
                              <th className="py-2 pr-3">Slot ID</th>
                              <th className="py-2 px-2">Target</th>
                              <th className="py-2 pl-2">Filename Regex Pattern</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EDF1EE]">
                            {cavaActivas.map((cavum) => (
                              <tr key={cavum.id}>
                                <td className="py-2 pr-3 font-mono font-medium text-[#17261F] whitespace-nowrap">
                                  {cavum.id}
                                </td>
                                <td className="py-2 px-2 text-[#53645B] whitespace-nowrap">
                                  {cavum.family} · {cavum.architecture} · {cavum.download_class}
                                </td>
                                <td className="py-2 pl-2 font-mono text-[11px] text-[#394A41] break-all">
                                  {cavum.filename_pattern || cavum.pattern || fonsActivo.pattern || '(any artifact)'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 3: REPARACIÓN Y SONDEO DE URL CANDIDATA (catalog_repair)      */}
      {/* ===================================================================== */}
      {tabulaActiva === 'repair' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={manejarSondaCandidata}
            className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-7"
          >
            <div className="flex items-start gap-3">
              <img
                src="/assets/red-robin.webp"
                alt="Red Robin shield — precautions and trust boundaries"
                width={42}
                height={42}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded object-contain"
              />
              <div>
                <div className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-[#17261F]">
                    Manual Candidate URL Verifier (catalog_repair)
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
                  Validate a replacement HTTPS payload URL before promoting it into the catalog. Enforces AUX trusted
                  domains, private-network exclusion, slot regex matching, and bounded HTTP HEAD/Range verification.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="candidate-slot" className="block text-xs font-medium text-[#17261F]">
                Target Download Slot (optional — auto-matches regex if left automatic)
              </label>
              <select
                id="candidate-slot"
                value={cavumCandidatoId}
                onChange={(evento) => setCavumCandidatoId(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 font-mono text-xs text-[#17261F]"
              >
                <option value="">Auto-match across all {bundle.download_slots.length} slots</option>
                {bundle.download_slots.map((cavum) => (
                  <option key={cavum.id} value={cavum.id}>
                    {cavum.id} — {cavum.family} ({cavum.architecture})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="candidate-url" className="block text-xs font-medium text-[#17261F]">
                Candidate Direct Payload URL
              </label>
              <input
                id="candidate-url"
                type="url"
                value={nexusCandidato}
                onChange={(evento) => setNexusCandidato(evento.target.value)}
                placeholder="https://cdimage.debian.org/..."
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                <span className="text-[#53645B]">Quick presets:</span>
                <button
                  type="button"
                  onClick={() => {
                    setCavumCandidatoId('');
                    setNexusCandidato(
                      'https://cdimage.debian.org/cdimage/weekly-builds/amd64/iso-cd/debian-testing-amd64-netinst.iso',
                    );
                  }}
                  className="font-medium text-[#28523D] hover:underline"
                >
                  Debian Testing Netinst (trusted)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCavumCandidatoId('');
                    setNexusCandidato('http://127.0.0.1/internal-secret.iso');
                  }}
                  className="font-medium text-[#991B1B] hover:underline"
                >
                  Loopback Guard Test (blocked)
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={sondeandoCandidata}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50"
            >
              {sondeandoCandidata ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Verify Candidate URL
            </button>
          </form>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 lg:col-span-5">
            <h2 className="text-base font-semibold text-[#17261F]">Probe Result</h2>
            {!resultadoSonda ? (
              <p className="mt-3 text-xs text-[#53645B]">
                Submit a candidate URL to run host-allowlist validation, regex slot matching, and a bounded live HTTP
                HEAD/Range check.
              </p>
            ) : (
              <div className="mt-3 space-y-3" data-testid="candidate-probe-result">
                <div
                  className={`rounded-md border p-3 text-xs font-medium ${
                    resultadoSonda.ok
                      ? 'border-[#C6DFCD] bg-[#F3FAF5] text-[#1D4D33]'
                      : 'border-[#E5BCB5] bg-[#FFF5F3] text-[#8C2D1F]'
                  }`}
                >
                  {resultadoSonda.ok ? (
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Verified reachable ({resultadoSonda.http_status}) · {resultadoSonda.elapsed_ms} ms
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                      {resultadoSonda.error || `Rejected (${resultadoSonda.status})`}
                    </span>
                  )}
                </div>

                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3 border-b border-[#EDF1EE] pb-1.5">
                    <dt className="text-[#53645B]">Matched Slot</dt>
                    <dd className="font-mono font-medium text-[#17261F]">{resultadoSonda.matched_slot_id || 'Unmatched'}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-[#EDF1EE] pb-1.5">
                    <dt className="text-[#53645B]">Extracted Release</dt>
                    <dd className="font-mono font-medium text-[#17261F]">{resultadoSonda.extracted_release || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-b border-[#EDF1EE] pb-1.5">
                    <dt className="text-[#53645B]">Payload Size</dt>
                    <dd className="font-mono font-medium text-[#17261F] tabular-nums">
                      {formatBytes(resultadoSonda.size_bytes)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#53645B]">Content-Type</dt>
                    <dd className="font-mono text-[#17261F]">{resultadoSonda.content_type || '—'}</dd>
                  </div>
                </dl>

                {resultadoSonda.ok && (
                  <button
                    type="button"
                    onClick={() => onApplyCandidate(resultadoSonda)}
                    className="w-full rounded-md border border-[#28523D] bg-[#F3F8F5] px-3 py-2 text-xs font-medium text-[#1E3F2E] hover:bg-[#28523D] hover:text-white"
                  >
                    Promote Verified Candidate to Catalog
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 4: NIVELES C:0..C:3 Y PRECAUCIONES (BLUE HIBOU & RED ROBIN)   */}
      {/* ===================================================================== */}
      {tabulaActiva === 'policy' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4">
            <div className="flex items-start gap-3">
              <img
                src="/assets/blue-hibou.svg"
                alt="Blue Hibou shield — deployment and crawler protocol"
                width={44}
                height={44}
                referrerPolicy="no-referrer"
                className="h-11 w-11 shrink-0 object-contain"
              />
              <div>
                <h2 className="text-base font-semibold text-[#17261F]">
                  Crawler Levels (PASCDE Bits C:9–8)
                </h2>
                <p className="mt-0.5 text-xs text-[#53645B]">
                  Blue Hibou marks active crawler and replication workflow depth rules.
                </p>
              </div>
            </div>

            <dl className="divide-y divide-[#EDF1EE] text-xs">
              {([0, 1, 2, 3] as CrawlerLevel[]).map((gradus) => (
                <div key={gradus} className="py-3">
                  <dt className="font-mono font-semibold text-[#17261F]">
                    {LOGOS_GRADUS[gradus].codigo} · {LOGOS_GRADUS[gradus].rotulo}
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[#53645B]">{LOGOS_GRADUS[gradus].resumen}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4">
            <div className="flex items-start gap-3">
              <img
                src="/assets/red-robin.webp"
                alt="Red Robin shield — precautions and safety boundaries"
                width={44}
                height={44}
                referrerPolicy="no-referrer"
                className="h-11 w-11 shrink-0 rounded object-contain"
              />
              <div>
                <h2 className="text-base font-semibold text-[#17261F]">
                  Crawler Precautions &amp; Trust Boundaries
                </h2>
                <p className="mt-0.5 text-xs text-[#53645B]">
                  Red Robin marks non-negotiable safety invariants enforced on every request.
                </p>
              </div>
            </div>

            <ul className="space-y-2.5 text-xs leading-relaxed text-[#53645B]">
              <li>
                <strong className="text-[#17261F]">Server-side catalog lookup:</strong> Full-catalog sweeps look up
                resources strictly by catalog ID on the server and never accept arbitrary target URLs.
              </li>
              <li>
                <strong className="text-[#17261F]">Per-resource host allowlists:</strong> Every probe and redirect hop
                is checked against the resource&apos;s own publisher host and declared mirror origins; private,
                loopback, and link-local IP addresses are blocked before connection.
              </li>
              <li>
                <strong className="text-[#17261F]">Metadata-only reads:</strong> No ISO or disk payload is downloaded;
                index reads are capped at {Math.round(AUX_CONFIG.crawler.max_response_bytes / (1024 * 1024))} MiB with a{' '}
                {Math.round(AUX_CONFIG.crawler.request_timeout_ms / 1000)}-second timeout and HTTPS downgrade refusal.
              </li>
              <li>
                <strong className="text-[#17261F]">Preservation guarantee:</strong> Stopping a sweep or encountering an
                upstream error never corrupts or clears the previously valid catalog.
              </li>
            </ul>
          </div>
        </section>
      )}

      {/* Pestaña: Registro compartido de Crawls y Menús iPXE (cero registro en tráfico pagado por el cliente) */}
      {tabulaActiva === 'registry' && <RegistryPanel />}
    </div>
  );
}
