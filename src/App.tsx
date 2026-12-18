// Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
// Ask-Jeeves project 01 has one entry point. Legacy hashes, hostnames and
// browser preferences cannot switch this build to a separate application.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Menu,
  X,
} from 'lucide-react';
import {observe,summary} from './lib/batch'
import rawCatalogData from './data/catalog.json';
import rawCrawlerData from './data/crawler_sources.json';
import type {
  AuxRecipe,
  BootEvidence,
  CandidateProbeResult,
  CatalogBundle,
  CatalogEntry,
  CatalogSweepItemResult,
  CrawlerBundle,
  DiscoveredVariant,
  ResolvedArtifact,
  WeeklyProposalMergeResult,
  WeeklyProposalSummary,
} from './types/aux';
import {
  buildCatalogExportDocument,
} from './lib/policy24';
import { construirEntradaCatalogoDesdeVariante } from './lib/variants';
import {
  AUX_CONFIG,
  PHAROS_ASK_JEEVES,
} from './lib/edition';
import { downloadJsonFile } from './utils/download';
import { CrawlerView, type TabulaRastreador } from './components/CrawlerView';

// Claves de almacenamiento local del navegador (definidas en `/aux.config.json`)
const CLAVE_ALMACEN_POLITICAS = AUX_CONFIG.storage_keys.policies;
const CLAVE_ALMACEN_PRIORIDADES = AUX_CONFIG.storage_keys.priorities;
const CLAVE_ALMACEN_EVIDENCIAS = AUX_CONFIG.storage_keys.boot_evidence;
const CLAVE_ALMACEN_RECETAS = AUX_CONFIG.storage_keys.recipes;
const CLAVE_ALMACEN_RASTREO = AUX_CONFIG.storage_keys.crawled_overrides;
const CLAVE_ALMACEN_DESCUBIERTAS = AUX_CONFIG.storage_keys.discovered_entries;
const paqueteCatalogo = rawCatalogData as unknown as CatalogBundle;
const paqueteRastreador = rawCrawlerData as unknown as CrawlerBundle;

/** Registro de sobrescritura en vivo producida por el rastreador o verificador. */
interface SobrescrituraRastreo {
  status?: string;
  integrity?: string;
  original_url?: string;
  release?: string;
  sha256?: string;
  size_bytes?: number;
  checked_at: string;
  http_verified: boolean;
  http_status?: number | null;
}

/** Lee de forma segura una entrada JSON desde `localStorage` con respaldo determinista. */
function leerAlmacenLocal<T>(clave: string, respaldo: T): T {
  try {
    const textoCrudo = window.localStorage.getItem(clave);
    return textoCrudo ? (JSON.parse(textoCrudo) as T) : respaldo;
  } catch {
    return respaldo;
  }
}

/** Persiste de forma segura una entrada JSON en `localStorage` tolerando límites de cuota. */
function guardarAlmacenLocal(clave: string, valor: unknown): void {
  try {
    window.localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Silencioso si el navegador opera en modo privado o sin cuota
  }
}

/**
 * Localiza la entrada de catálogo más precisa para un artefacto resuelto,
 * evitando colisiones cuando una fuente produce varias ranuras hermanas.
 */
function localizarEntradaParaArtefacto(
  entradasBase: CatalogEntry[],
  fuenteId: string,
  artefacto: ResolvedArtifact,
  idsYaAsignados: Set<string>,
): CatalogEntry | undefined {
  if (artefacto.slot_id) {
    const porRanura = entradasBase.find((e) => e.id === artefacto.slot_id && !idsYaAsignados.has(e.id));
    if (porRanura) return porRanura;
  }

  const prefijoArchivo = artefacto.filename.split('-').slice(0, 2).join('-').toLowerCase();
  if (prefijoArchivo) {
    const porNombre = entradasBase.find(
      (e) =>
        !idsYaAsignados.has(e.id) &&
        e.architecture === artefacto.architecture &&
        (e.original_url.toLowerCase().includes(prefijoArchivo) || e.id.toLowerCase().includes(prefijoArchivo)),
    );
    if (porNombre) return porNombre;
  }

  const porFuente = entradasBase.find(
    (e) => !idsYaAsignados.has(e.id) && (e.id === fuenteId || e.id.startsWith(`${fuenteId}-`)),
  );
  if (porFuente) return porFuente;

  const familiaNormalizada = artefacto.family.toLowerCase();
  return entradasBase.find((e) => {
    if (idsYaAsignados.has(e.id)) return false;
    const famEntrada = e.family.toLowerCase();
    const familiaCoincide =
      famEntrada === familiaNormalizada ||
      famEntrada.includes(familiaNormalizada) ||
      familiaNormalizada.includes(famEntrada);
    return familiaCoincide && e.architecture === artefacto.architecture;
  });
}

export default function App() {
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

  const [tabRastreador, setTabRastreador] = useState<TabulaRastreador>(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      const validas: TabulaRastreador[] = [
        'catalog',
        'ai',
        'registry',
        'proposal',
        'sources',
        'repair',
        'policy',
        'publish',
      ];
      if (tabParam && validas.includes(tabParam as TabulaRastreador)) {
        return tabParam as TabulaRastreador;
      }
    } catch {
      // Ignora entornos sin window.location
    }
    return 'catalog';
  });

  // Catálogo base reactivo (actualizable en caliente al importar propuestas semanales de Avatar)
  const [baseGuardada]=useState(()=>leerAlmacenLocal<CatalogBundle | null>('aux.sweep.base.'+paqueteCatalogo.version,null))
  const [entradasBase, setEntradasBase] = useState<CatalogEntry[]>(baseGuardada?.entries||paqueteCatalogo.entries);
  const [versionCatalogo, setVersionCatalogo] = useState<string>(baseGuardada?.version||paqueteCatalogo.version);
  const [propuestaSemanal, setPropuestaSemanal] = useState<WeeklyProposalSummary | undefined>(
    baseGuardada?.weekly_proposal||paqueteCatalogo.weekly_proposal,
  );

  // Estado editable persistido en el navegador (Cosmos)
  const [sobrescriturasPolitica] = useState<Record<string, string>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_POLITICAS, {}),
  );
  const [sobrescriturasPrioridad] = useState<Record<string, string>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_PRIORIDADES, {}),
  );
  const [mapaEvidenciaArranque] = useState<Record<string, BootEvidence>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_EVIDENCIAS, {}),
  );
  const [sobrescriturasRastreo, setSobrescriturasRastreo] = useState<Record<string, SobrescrituraRastreo>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_RASTREO, {}),
  );
  const [entradasDescubiertas, setEntradasDescubiertas] = useState<CatalogEntry[]>(() => {
    const guardadas = leerAlmacenLocal<CatalogEntry[]>(CLAVE_ALMACEN_DESCUBIERTAS, []);
    const idsSemilla = new Set(entradasBase.map((e) => e.id));
    const urlsSemilla = new Set(entradasBase.map((e) => e.original_url.trim().toLowerCase()));
    return guardadas.filter(
      (e) => !idsSemilla.has(e.id) && !urlsSemilla.has((e.original_url || '').trim().toLowerCase()),
    );
  });
  const [recetas, setRecetas] = useState<AuxRecipe[]>(() => {
    const guardadas = leerAlmacenLocal<AuxRecipe[]>(CLAVE_ALMACEN_RECETAS, []);
    const personalizadas = guardadas.filter((r) => r.custom);
    return [...paqueteCatalogo.recipes, ...personalizadas];
  });

  const [mensajeAviso, setMensajeAviso] = useState<string | null>(null);
  const chronosAvisoRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincronización automática con `localStorage`
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_RASTREO, sobrescriturasRastreo), [sobrescriturasRastreo]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_DESCUBIERTAS, entradasDescubiertas), [entradasDescubiertas]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_RECETAS, recetas), [recetas]);

  // Limpieza segura del temporizador de aviso al desmontar
  useEffect(() => {
    return () => {
      if (chronosAvisoRef.current) clearTimeout(chronosAvisoRef.current);
    };
  }, []);

  /** Muestra un aviso transitorio accesible limpiando cualquier temporizador previo. */
  const mostrarAviso = (mensaje: string) => {
    if (chronosAvisoRef.current) clearTimeout(chronosAvisoRef.current);
    setMensajeAviso(mensaje);
    chronosAvisoRef.current = setTimeout(() => {
      setMensajeAviso((previo) => (previo === mensaje ? null : previo));
      chronosAvisoRef.current = null;
    }, 3400);
  };

  /**
   * Proyección reactiva de las entradas base (incluyendo propuestas semanales)
   * + variantes descubiertas incorporadas por el operador en esta sesión.
   */
  const entradasCatalogo: CatalogEntry[] = useMemo(() => {
    const listaCombinada = [...entradasBase, ...entradasDescubiertas];
    return listaCombinada.map((base) => {
      const politica = sobrescriturasPolitica[base.id] ?? base.policy;
      const prioridad = sobrescriturasPrioridad[base.id] ?? base.priority ?? '0';
      const rastreo = sobrescriturasRastreo[base.id];
      const veritas = mapaEvidenciaArranque[base.id];

      let disponibilidad = base.availability;
      let estado = base.state;
      let mascaraConocimiento = base.known_mask;
      let pruebaArranque = base.audit.boot_test;

      if (rastreo?.http_verified) {
        disponibilidad = disponibilidad | 4; // Bit A:4 (Origen HTTP verificado)
        mascaraConocimiento = mascaraConocimiento | (1 << 18);
      }
      if (rastreo && !rastreo.http_verified) {
        disponibilidad &= ~4
        mascaraConocimiento = rastreo.status==='temporarily-unavailable' ? mascaraConocimiento & ~(1<<18) : mascaraConocimiento | (1<<18)
      }
      if (veritas) {
        estado = estado | 8; // Bit S:8 (Arranque real atestiguado hasta login)
        mascaraConocimiento = mascaraConocimiento | (1 << 15);
        pruebaArranque = 'login-reached';
      }

      return {
        ...base,
        priority: prioridad,
        policy: politica,
        availability: disponibilidad,
        state: estado,
        known_mask: mascaraConocimiento,
        original_url: rastreo?.original_url || base.original_url,
        release: rastreo?.release || base.release,
        sha256: rastreo?.sha256 || base.sha256,
        size_bytes: rastreo?.size_bytes || base.size_bytes,
        boot_evidence: veritas ?? base.boot_evidence,
        audit: {
          ...base.audit,
          verified: rastreo?.http_verified ?? base.audit.verified,
          status: rastreo?.status ?? (rastreo?.http_verified ? 'reachable' : base.audit.status),
          integrity: rastreo?.integrity ?? base.audit.integrity,
          http_status: rastreo ? rastreo.http_status ?? null : base.audit.http_status,
          checked_at: rastreo?.checked_at || base.audit.checked_at,
          boot_test: pruebaArranque,
        },
      };
    });
  }, [
    entradasBase,
    entradasDescubiertas,
    sobrescriturasPolitica,
    sobrescriturasPrioridad,
    mapaEvidenciaArranque,
    sobrescriturasRastreo,
  ]);

  /**
   * Aplica los artefactos resueltos por el rastreador de fuentes declaradas
   * sobre entradas distintas del catálogo.
   */
  const aplicarArtefactosRastreados = (fuenteId: string, artefactos: ResolvedArtifact[]): number => {
    const marcaAhora = new Date().toISOString();
    const actualizaciones: Record<string, SobrescrituraRastreo> = {};
    const idsAsignados = new Set<string>();

    for (const artefacto of artefactos) {
      const coincidencia = localizarEntradaParaArtefacto(
        entradasCatalogo,
        fuenteId,
        artefacto,
        idsAsignados,
      );
      if (coincidencia) {
        idsAsignados.add(coincidencia.id);
        actualizaciones[coincidencia.id] = {
          original_url: artefacto.original_url,
          release: artefacto.release,
          sha256: artefacto.sha256 || undefined,
          size_bytes: artefacto.size_bytes || undefined,
          checked_at: marcaAhora,
          http_verified: artefacto.http_verified !== false,
          http_status: artefacto.http_status ?? 200,
        };
      }
    }

    const totalAplicados = Object.keys(actualizaciones).length;
    if (totalAplicados > 0) {
      setSobrescriturasRastreo((previo) => ({ ...previo, ...actualizaciones }));
      mostrarAviso(`Applied ${totalAplicados} crawled update(s) from ${fuenteId} to catalog.`);
    }
    return totalAplicados;
  };

  /**
   * Sincroniza la observación HTTP y SHA-256 obtenida en el barrido del catálogo
   * completo (367+ recursos) hacia la entrada correspondiente.
   */
  // Merge each chunk in one React state change. Duplicates are eliminated even across reloads.
  const aplicarLote = (filas:CatalogSweepItemResult[], altas:CatalogEntry[])=>{
    if(filas.some(r=>r.status!=='dry-run'))setSobrescriturasRastreo(prev=>{
      const out={...prev}
      for(const r of filas){
        if(r.status==='dry-run')continue
        const e=entradasCatalogo.find(x=>x.id===r.entry_id)
        if(!e||out[e.id]?.checked_at>r.started_at)continue
        const obs=observe(e,r)
        out[e.id]={...out[e.id],sha256:obs.sha256,size_bytes:obs.size_bytes,checked_at:r.started_at,
          http_verified:obs.audit.verified,http_status:r.http_status,status:obs.audit.status,integrity:obs.audit.integrity}
      }
      return out
    })
    if(altas.length)setEntradasDescubiertas(prev=>{
      const urls=new Set([...entradasBase,...prev].map(e=>e.original_url))
      const ids=new Set([...entradasBase,...prev].map(e=>e.id))
      return [...prev,...altas.filter(e=>!ids.has(e.id)&&!urls.has(e.original_url))]
    })
  }
  /**
   * Incorpora una variante hermana descubierta por el rastreador como nueva
   * entrada completa en el catálogo vivo (incrementando de 367 a 368+).
   */
  const agregarVarianteAlCatalogo = (
    codexPadre: CatalogEntry,
    variante: DiscoveredVariant,
  ): boolean => {
    const urlObjetivo = variante.original_url.trim().toLowerCase();
    const yaExiste = entradasCatalogo.some(
      (e) => e.original_url.trim().toLowerCase() === urlObjetivo,
    );
    if (yaExiste) {
      mostrarAviso(`"${variante.filename}" is already present in the catalog.`);
      return false;
    }

    const idsExistentes = new Set(entradasCatalogo.map((e) => e.id));
    const nuevaEntrada = construirEntradaCatalogoDesdeVariante(codexPadre, variante, idsExistentes);
    nuevaEntrada.parent_entry_id=codexPadre.parent_entry_id||codexPadre.id
    setEntradasDescubiertas((previas) => [...previas, nuevaEntrada]);
    mostrarAviso(
      `Added discovered variant "${nuevaEntrada.id}" to catalog (${entradasCatalogo.length + 1} resources).`,
    );
    return true;
  };

  /**
   * Promueve una URL candidata verificada (`catalog_repair`) al recurso
   * emparejado del catálogo, evitando sobrescribir recursos no relacionados.
   */
  const aplicarSondaCandidata = (sonda: CandidateProbeResult) => {
    if (!sonda.ok) return;
    const objetivo =
      (sonda.matched_slot_id && entradasCatalogo.find((e) => e.id === sonda.matched_slot_id)) ||
      (sonda.matched_source_id &&
        entradasCatalogo.find(
          (e) => e.id === sonda.matched_source_id || e.id.startsWith(`${sonda.matched_source_id}-`),
        )) ||
      null;

    if (!objetivo) {
      mostrarAviso('Candidate verified reachable, but no matching catalog entry ID was found to update.');
      return;
    }

    setSobrescriturasRastreo((previo) => ({
      ...previo,
      [objetivo.id]: {
        original_url: sonda.final_url || sonda.url,
        release: sonda.extracted_release || objetivo.release,
        size_bytes: sonda.size_bytes || objetivo.size_bytes,
        checked_at: new Date().toISOString(),
        http_verified: true,
        http_status: sonda.http_status,
      },
    }));
    mostrarAviso(`Promoted verified candidate URL into "${objetivo.id}".`);
  };

  /**
   * Aplica una propuesta semanal validada (`aux-catalog-v8`) al catálogo vivo
   * preservando las decisiones manuales P/CDE y deduplicando entradas locales.
   */
  const aplicarPropuestaSemanal = (resultado: WeeklyProposalMergeResult) => {
    const idsFusionados = new Set(resultado.merged_entries.map((e) => e.id));
    const urlsFusionadas = new Set(resultado.merged_entries.map((e) => e.original_url.trim().toLowerCase()));
    guardarAlmacenLocal('aux.sweep.base.'+paqueteCatalogo.version,{entries:resultado.merged_entries,weekly_proposal:resultado.summary,version:resultado.summary.version})
    setSobrescriturasRastreo({})
    setEntradasBase(resultado.merged_entries);
    setEntradasDescubiertas((previas) =>
      previas.filter(
        (e) => !idsFusionados.has(e.id) && !urlsFusionadas.has((e.original_url || '').trim().toLowerCase()),
      ),
    );
    setRecetas(resultado.merged_recipes);
    setPropuestaSemanal(resultado.summary);
    if (resultado.summary.version) {
      setVersionCatalogo(resultado.summary.version);
    }
    mostrarAviso(
      `Applied ${resultado.summary.version}: ${resultado.updated.length} updated, +${resultado.added.length} new (${resultado.merged_entries.length} total).`,
    );
  };

  const exportarCatalogoJson = () => {
    const documento = {...paqueteCatalogo,...buildCatalogExportDocument(entradasCatalogo,versionCatalogo),
      updated_at:new Date().toISOString(), audit_checked_at:entradasCatalogo.map(e=>e.audit.checked_at).sort().at(-1),
      weekly_proposal:propuestaSemanal,recipes:recetas,audit_summary:summary(entradasCatalogo),entries:entradasCatalogo};
    downloadJsonFile('catalog.json', documento);
    mostrarAviso(`Exportado catalog.json con ${entradasCatalogo.length} recursos.`);
  };

  const anadirRecetaPersonalizada = (receta: AuxRecipe) => {
    setRecetas((previas) => [receta, ...previas]);
    mostrarAviso(`Added structured iPXE recipe "${receta.id}" to components.ipxe.`);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#17261F] flex flex-col">
      {/* Barra superior de 3 zonas para el portal independiente aux.ask-jeeves.pro */}
      <header className="sticky top-0 z-20 h-14 border-b border-[#D7DFD8] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Zona 1: Marca única limpia */}
          <a
            href="#crawler"
            aria-label="aux.ask-jeeves.pro home"
            onClick={(evento) => {
              evento.preventDefault();
              setTabRastreador('catalog');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aux-logo.png"
              alt=""
              width={28}
              height={28}
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded object-contain shrink-0"
            />
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#17261F]">
              <span className="text-[#DE612C]">./</span>ask-jeeves
            </span>
          </a>

          {/* Zona 2: Enlaces concisos en una sola línea */}
          <nav
            aria-label="Ask-Jeeves Crawler navigation"
            className="hidden lg:flex items-center gap-6 text-sm"
          >
            <a
              href="#crawler"
              onClick={(evento) => {
                evento.preventDefault();
                setTabRastreador('catalog');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tabRastreador === 'catalog'
                  ? 'font-semibold text-[#17261F]'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              Catalog Sweep
            </a>
            <a
              href="#crawler"
              data-testid="topbar-ai-engine"
              onClick={(evento) => {
                evento.preventDefault();
                setTabRastreador('ai');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tabRastreador === 'ai'
                  ? 'font-semibold text-[#17261F]'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              AI Engine
            </a>
            <a
              href="#crawler"
              onClick={(evento) => {
                evento.preventDefault();
                setTabRastreador('proposal');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tabRastreador === 'proposal'
                  ? 'font-semibold text-[#17261F]'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              Weekly Sync
            </a>
            <a
              href="#crawler"
              data-testid="topbar-publish-api"
              onClick={(evento) => {
                evento.preventDefault();
                setTabRastreador('publish');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tabRastreador === 'publish'
                  ? 'font-semibold text-[#17261F]'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              Publish &amp; API
            </a>
            <a href="/consola/" className="whitespace-nowrap shrink-0 text-[#28523D] hover:underline">
              Consola rápida
            </a>
          </nav>

          {/* Zona 3: Acción principal única */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMenuMovilAbierto((prev) => !prev)}
              className="rounded-md p-2 text-[#394A41] hover:bg-[#F1F4F1] lg:hidden"
            >
              {menuMovilAbierto ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={exportarCatalogoJson}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Exportar catalog.json</span>
              <span className="sm:hidden">Exportar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Menú desplegable móvil en modo independiente */}
      {menuMovilAbierto && (
        <nav
          aria-label="Mobile Ask-Jeeves navigation"
          className="border-b border-[#D7DFD8] bg-white px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col gap-2 text-sm">
            <button
              type="button"
              onClick={() => {
                setTabRastreador('catalog');
                setMenuMovilAbierto(false);
              }}
              className="rounded px-2.5 py-1.5 text-left font-medium text-[#17261F] hover:bg-[#F1F4F1]"
            >
              Catalog Sweep
            </button>
            <button
              type="button"
              onClick={() => {
                setTabRastreador('ai');
                setMenuMovilAbierto(false);
              }}
              className="rounded px-2.5 py-1.5 text-left font-medium text-[#17261F] hover:bg-[#F1F4F1]"
            >
              AI Engine
            </button>
            <button
              type="button"
              onClick={() => {
                setTabRastreador('proposal');
                setMenuMovilAbierto(false);
              }}
              className="rounded px-2.5 py-1.5 text-left font-medium text-[#17261F] hover:bg-[#F1F4F1]"
            >
              Weekly Sync
            </button>
            <button
              type="button"
              onClick={() => {
                setTabRastreador('publish');
                setMenuMovilAbierto(false);
              }}
              className="rounded px-2.5 py-1.5 text-left font-medium text-[#17261F] hover:bg-[#F1F4F1]"
            >
              Publish &amp; API
            </button>
            <a href="/consola/" className="rounded px-2.5 py-1.5 font-medium text-[#28523D] hover:bg-[#F1F4F1]">
              Consola rápida
            </a>
          </div>
        </nav>
      )}

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <CrawlerView
          bundle={paqueteRastreador}
          catalogVersion={versionCatalogo}
          entries={entradasCatalogo}
          recipes={recetas}
          weeklyProposal={propuestaSemanal}
          activeTab={tabRastreador}
          onTabChange={setTabRastreador}
          onApplyArtifacts={aplicarArtefactosRastreados}
          onApplyCandidate={aplicarSondaCandidata}
          onBatchResults={aplicarLote}
          onAddDiscoveredVariant={agregarVarianteAlCatalogo}
          onApplyWeeklyProposal={aplicarPropuestaSemanal}
          onAddRecipe={anadirRecetaPersonalizada}
          onExportCatalog={exportarCatalogoJson}
        />
      </main>

      <footer className="border-t border-[#E4EAE5] bg-white px-4 py-4 text-xs text-[#53645B] sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-[#17261F]">{PHAROS_ASK_JEEVES.dominio}</span>
            <span>· Ask-Jeeves Crawler v{PHAROS_ASK_JEEVES.version}</span>
            <span>·</span>
            <a
              href={PHAROS_ASK_JEEVES.origenPadre}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#28523D] hover:underline"
            >
              ask-jeeves.pro
            </a>
            <span>·</span>
            <a
              href={PHAROS_ASK_JEEVES.origenAuxOficial}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#28523D] hover:underline"
            >
              AUX Assist Suite · sitio externo
            </a>
            <span>·</span>
            <a
              href={PHAROS_ASK_JEEVES.repositorioGit}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="footer-github-link"
              className="font-medium text-[#28523D] hover:underline"
            >
              GitHub
            </a>
            <span>·</span>
            <button
              type="button"
              data-testid="footer-downloads-link"
              onClick={() => setTabRastreador('publish')}
              className="font-medium text-[#28523D] hover:underline"
            >
              Downloads
            </button>
            <span>·</span>
            <a
              href="https://www.alawise.es/1-s"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#28523D] hover:underline"
            >
              alawise.es/1-s
            </a>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
            <span>
              {entradasCatalogo.length} resources · {paqueteRastreador.download_sources.length} sources
            </span>
          </div>
        </div>
      </footer>

      {mensajeAviso && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-md bg-[#17261F] px-4 py-3 text-xs font-medium text-white shadow-lg"
        >
          {mensajeAviso}
        </div>
      )}
    </div>
  );
}
