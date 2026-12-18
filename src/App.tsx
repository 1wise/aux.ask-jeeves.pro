/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Aplicación Raíz y Marco Oficial aux.1-s.es (Cosmos)
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Integra el Estudio de Rastreo Completo (685+ recursos + descubrimiento de
 *   variantes) dentro del marco visual y documental oficial de `aux.1-s.es`:
 *   - Logotipo oficial (`/assets/aux-logo.png`) y marca `./aux` + selectores
 *     de portales `PXE>_` (tipografía bitmap `PXE Bits`) y `tec.*`.
 *   - Navegación basada en enlaces reales `<a href="#...">` sincronizados con
 *     `window.location.hash` y agrupados en las tres secciones oficiales
 *     (`01 · ISO Y MEDIOS`, `02 · ASISTENCIA`, `03 · DESPLIEGUE`).
 *   - Obra gráfica destacada (`/assets/aux-featured.webp`, Blue Hibou & Red
 *     Robin Fantasy Tech Portrait) con enlace directo a la imagen completa y
 *     descarga, preservando el lema y créditos de `1wise/aux.1-s.es`.
 *   - Estado reactivo persistido en `localStorage` que permite añadir al
 *     catálogo vivo las variantes descubiertas por el rastreador (367 -> 368+).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - cosmos (griego): estado global unificado de la sesión.
 *   - veritas (latín): evidencias de arranque y observaciones verificadas.
 *   - chronos (griego): temporizador de notificaciones transitorias.
 *   - morphe (griego): variantes descubiertas incorporadas al catálogo vivo.
 *   - nexus (latín): enlaces reales de navegación por hash y portales externos.
 * ============================================================================
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  HardDrive,
  Layers,
  LayoutGrid,
  Menu,
  Network,
  Radar,
  Terminal,
  X,
} from 'lucide-react';
import {observe,summary} from './lib/batch'
import rawCatalogData from './data/catalog.json';
import rawSoftwareData from './data/software.json';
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
  NavSection,
  ResolvedArtifact,
  SoftwareCatalog,
  WeeklyProposalMergeResult,
  WeeklyProposalSummary,
} from './types/aux';
import {
  buildCatalogExportDocument,
  encodeWord24,
  mergeStatusSnapshot,
  type StatusSnapshotInput,
} from './lib/policy24';
import { construirEntradaCatalogoDesdeVariante } from './lib/variants';
import {
  AUX_CONFIG,
  PHAROS_ASK_JEEVES,
  resolverModoEdicionInicial,
  type ModoEdicionAux,
} from './lib/edition';
import { downloadJsonFile } from './utils/download';
import { CrawlerView, type TabulaRastreador } from './components/CrawlerView';
import { WorkspaceView } from './components/WorkspaceView';
import { CatalogueView } from './components/CatalogueView';
import { InstallerView } from './components/InstallerView';
import { RecipesView } from './components/RecipesView';
import { SystemsView } from './components/SystemsView';

// Claves de almacenamiento local del navegador (definidas en `/aux.config.json`)
const CLAVE_ALMACEN_POLITICAS = AUX_CONFIG.storage_keys.policies;
const CLAVE_ALMACEN_PRIORIDADES = AUX_CONFIG.storage_keys.priorities;
const CLAVE_ALMACEN_EVIDENCIAS = AUX_CONFIG.storage_keys.boot_evidence;
const CLAVE_ALMACEN_RECETAS = AUX_CONFIG.storage_keys.recipes;
const CLAVE_ALMACEN_RASTREO = AUX_CONFIG.storage_keys.crawled_overrides;
const CLAVE_ALMACEN_DESCUBIERTAS = AUX_CONFIG.storage_keys.discovered_entries;
const CLAVE_ALMACEN_EDICION = AUX_CONFIG.storage_keys.edition_mode;

/** Semillas oficiales sincronizadas desde `1wise/aux.1-s.es` (`v8.0.1-beta.9`). */
const paqueteCatalogo = rawCatalogData as unknown as CatalogBundle;
const paqueteRastreador = rawCrawlerData as unknown as CrawlerBundle;
const paqueteSoftware = rawSoftwareData as unknown as {
  catalogs: Record<'alpine' | 'debian' | 'fedora', SoftwareCatalog>;
  templates: Record<'alpine' | 'debian' | 'fedora', string>;
};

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

/** Registro de sobrescritura de observaciones proveniente de `aux-status-v1`. */
interface SobrescrituraInstantanea {
  availability: number;
  state: number;
  known_mask: number;
  checked_at: string;
  boot_test: string;
}

/** Conjunto válido de secciones direccionables mediante `#hash`. */
const SECCIONES_VALIDAS = new Set<NavSection>([
  'crawler',
  'catalogue',
  'workspace',
  'installer',
  'recipes',
  'systems',
]);

/** Lee la sección inicial a partir de `window.location.hash` (respaldo: `crawler`). */
function leerSeccionDesdeHash(): NavSection {
  try {
    const hashLimpio = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase() as NavSection;
    if (SECCIONES_VALIDAS.has(hashLimpio)) return hashLimpio;
  } catch {
    // Entorno sin window.location.hash
  }
  return 'crawler';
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
  // Sincronización bidireccional entre sección activa y `#hash` del navegador
  const [seccionActiva, setSeccionActiva] = useState<NavSection>(() => leerSeccionDesdeHash());
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

  // Modo de edición dual: `standalone` (`aux.ask-jeeves.pro`) vs `suite` (`aux.1-s.es`)
  const [modoEdicion, setModoEdicion] = useState<ModoEdicionAux>(() => {
    try {
      const preferenciaGuardada = window.localStorage.getItem(CLAVE_ALMACEN_EDICION);
      return resolverModoEdicionInicial(
        window.location.hostname,
        window.location.search,
        import.meta.env.VITE_AUX_EDITION,
        preferenciaGuardada,
      );
    } catch {
      return 'standalone';
    }
  });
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
  const [sobrescriturasPolitica, setSobrescriturasPolitica] = useState<Record<string, string>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_POLITICAS, {}),
  );
  const [sobrescriturasPrioridad, setSobrescriturasPrioridad] = useState<Record<string, string>>(() =>
    leerAlmacenLocal(CLAVE_ALMACEN_PRIORIDADES, {}),
  );
  const [mapaEvidenciaArranque, setMapaEvidenciaArranque] = useState<Record<string, BootEvidence>>(() =>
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
  const [sobrescriturasInstantanea, setSobrescriturasInstantanea] = useState<
    Record<string, SobrescrituraInstantanea>
  >({});
  const [recetas, setRecetas] = useState<AuxRecipe[]>(() => {
    const guardadas = leerAlmacenLocal<AuxRecipe[]>(CLAVE_ALMACEN_RECETAS, []);
    const personalizadas = guardadas.filter((r) => r.custom);
    return [...paqueteCatalogo.recipes, ...personalizadas];
  });

  const [recursoSeleccionadoId, setRecursoSeleccionadoId] = useState<string>(
    paqueteCatalogo.entries[0]?.id || 'debian-testing-amd64',
  );
  const [mensajeAviso, setMensajeAviso] = useState<string | null>(null);
  const chronosAvisoRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincronización automática con `localStorage`
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_POLITICAS, sobrescriturasPolitica), [sobrescriturasPolitica]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_PRIORIDADES, sobrescriturasPrioridad), [sobrescriturasPrioridad]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_EVIDENCIAS, mapaEvidenciaArranque), [mapaEvidenciaArranque]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_RASTREO, sobrescriturasRastreo), [sobrescriturasRastreo]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_DESCUBIERTAS, entradasDescubiertas), [entradasDescubiertas]);
  useEffect(() => guardarAlmacenLocal(CLAVE_ALMACEN_RECETAS, recetas), [recetas]);

  // Escucha los cambios de `#hash` para respetar botones Atrás/Adelante y enlaces directos
  useEffect(() => {
    const manejarCambioHash = () => {
      setSeccionActiva(leerSeccionDesdeHash());
      setMenuMovilAbierto(false);
    };
    window.addEventListener('hashchange', manejarCambioHash);
    return () => window.removeEventListener('hashchange', manejarCambioHash);
  }, []);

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

  /** Cambia de vista manteniendo sincronizado el fragmento `#seccion` de la URL. */
  const navegarASeccion = (destino: NavSection) => {
    setSeccionActiva(destino);
    setMenuMovilAbierto(false);
    try {
      if (window.location.hash !== `#${destino}`) {
        window.history.pushState(null, '', `#${destino}`);
      }
    } catch {
      // Silencioso en entornos restringidos
    }
  };

  /** Alterna entre el portal independiente `aux.ask-jeeves.pro` y el entorno completo `aux.1-s.es`. */
  const cambiarModoEdicion = (siguienteModo: ModoEdicionAux) => {
    setModoEdicion(siguienteModo);
    setMenuMovilAbierto(false);
    try {
      window.localStorage.setItem(CLAVE_ALMACEN_EDICION, siguienteModo);
    } catch {
      // Silencioso en modo privado
    }
    if (siguienteModo === 'standalone') {
      navegarASeccion('crawler');
      mostrarAviso(`Switched to ${PHAROS_ASK_JEEVES.dominio} standalone crawler edition.`);
    } else {
      mostrarAviso('Opened full aux.1-s.es workbench (all 6 AUX modules).');
    }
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
      const instantanea = sobrescriturasInstantanea[base.id];
      const rastreo = sobrescriturasRastreo[base.id];
      const veritas = mapaEvidenciaArranque[base.id];

      let disponibilidad = instantanea ? instantanea.availability : base.availability;
      let estado = instantanea ? instantanea.state : base.state;
      let mascaraConocimiento = instantanea ? instantanea.known_mask : base.known_mask;
      let pruebaArranque = instantanea ? instantanea.boot_test : base.audit.boot_test;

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
          checked_at: rastreo?.checked_at || instantanea?.checked_at || base.audit.checked_at,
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
    sobrescriturasInstantanea,
    sobrescriturasRastreo,
  ]);

  /** Conjunto de IDs con cambios locales pendientes respecto a la semilla oficial. */
  const idsModificados = useMemo(() => {
    return new Set<string>([
      ...Object.keys(sobrescriturasPolitica),
      ...Object.keys(sobrescriturasPrioridad),
      ...Object.keys(mapaEvidenciaArranque),
      ...Object.keys(sobrescriturasRastreo),
      ...entradasDescubiertas.map((e) => e.id),
    ]);
  }, [
    sobrescriturasPolitica,
    sobrescriturasPrioridad,
    mapaEvidenciaArranque,
    sobrescriturasRastreo,
    entradasDescubiertas,
  ]);

  /** Grupos oficiales de navegación de `aux.1-s.es` con enlaces reales `<a href="#...">`. */
  const gruposNavegacion = useMemo(
    () => [
      {
        codigo: '01 · ISO Y MEDIOS',
        elementos: [
          {
            id: 'crawler' as NavSection,
            label: 'Crawler Studio',
            subtitle: `${entradasCatalogo.length} resources · ${paqueteRastreador.download_sources.length} sources`,
            icon: Radar,
          },
          {
            id: 'catalogue' as NavSection,
            label: 'Catalog & PASCDE',
            subtitle: `${entradasCatalogo.length} entries · 24 bits`,
            icon: Layers,
          },
          {
            id: 'installer' as NavSection,
            label: 'OS Installer',
            subtitle: 'Debian, Fedora, Alpine',
            icon: HardDrive,
          },
          {
            id: 'recipes' as NavSection,
            label: 'Netboot Recipes',
            subtitle: 'components.ipxe',
            icon: Network,
          },
        ],
      },
      {
        codigo: '02 · ASISTENCIA',
        elementos: [
          {
            id: 'workspace' as NavSection,
            label: 'Workspace',
            subtitle: 'Overview & pipeline',
            icon: LayoutGrid,
          },
          {
            id: 'systems' as NavSection,
            label: 'Systems & Release',
            subtitle: 'Enter, observe, VT6',
            icon: Terminal,
          },
        ],
      },
    ],
    [entradasCatalogo.length],
  );

  const navegacionPlana = useMemo(
    () => gruposNavegacion.flatMap((g) => g.elementos),
    [gruposNavegacion],
  );

  const actualizarPolitica = (recursoId: string, siguientePolitica: string) => {
    const semilla = entradasBase.find((e) => e.id === recursoId);
    setSobrescriturasPolitica((previo) => {
      const siguiente = { ...previo };
      if (semilla && semilla.policy.toUpperCase() === siguientePolitica.toUpperCase()) {
        delete siguiente[recursoId];
      } else {
        siguiente[recursoId] = siguientePolitica.toUpperCase();
      }
      return siguiente;
    });
  };

  const actualizarPrioridad = (recursoId: string, siguientePrioridad: string) => {
    setSobrescriturasPrioridad((previo) => {
      const siguiente = { ...previo };
      if (siguientePrioridad.toUpperCase() === '0') {
        delete siguiente[recursoId];
      } else {
        siguiente[recursoId] = siguientePrioridad.toUpperCase();
      }
      return siguiente;
    });
  };

  const restablecerPolitica = (recursoId: string) => {
    setSobrescriturasPolitica((previo) => {
      const siguiente = { ...previo };
      delete siguiente[recursoId];
      return siguiente;
    });
    setSobrescriturasPrioridad((previo) => {
      const siguiente = { ...previo };
      delete siguiente[recursoId];
      return siguiente;
    });
    mostrarAviso(`Reset PASCDE bits for ${recursoId} to upstream seed.`);
  };

  const registrarEvidenciaArranque = (recursoId: string, evidencia: BootEvidence) => {
    setMapaEvidenciaArranque((previo) => ({ ...previo, [recursoId]: evidencia }));
    mostrarAviso(`Recorded aux-boot-evidence-v1 (S:8 Login) for ${recursoId}.`);
  };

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
      `Applied ${resultado.summary.version}: ${resultado.updated.length} updated, +${resultado.added.length} new verified (${resultado.merged_entries.length} total).`,
    );
  };

  const exportarCatalogoJson = () => {
    const documento = {...paqueteCatalogo,...buildCatalogExportDocument(entradasCatalogo,versionCatalogo),
      updated_at:new Date().toISOString(), audit_checked_at:entradasCatalogo.map(e=>e.audit.checked_at).sort().at(-1),
      weekly_proposal:propuestaSemanal,recipes:recetas,audit_summary:summary(entradasCatalogo),entries:entradasCatalogo};
    downloadJsonFile('catalog.json', documento);
    mostrarAviso(`Exported catalog.json (${entradasCatalogo.length} resources, ${versionCatalogo}).`);
  };

  const exportarEstadoPublico = () => {
    const documentoEstado = {
      schema: 'aux-status-v1',
      version: versionCatalogo,
      checked_at: new Date().toISOString(),
      entries: entradasCatalogo.map((entrada) => ({
        id: entrada.id,
        identity: entrada.identity,
        word24: encodeWord24(entrada.policy, entrada.availability, entrada.state, entrada.priority || '0'),
        checked_at: entrada.audit.checked_at || new Date().toISOString(),
        boot_test: { status: entrada.audit.boot_test },
        boot_evidence: entrada.boot_evidence,
      })),
    };
    downloadJsonFile('status-public.json', documentoEstado);
    mostrarAviso('Exported status-public.json (aux-status-v1).');
  };

  const importarInstantaneaEstado = (instantanea: StatusSnapshotInput): { ok: boolean; message: string } => {
    try {
      const resultado = mergeStatusSnapshot(entradasCatalogo, instantanea);
      const siguientesObservaciones: Record<string, SobrescrituraInstantanea> = {};
      for (const entrada of resultado.entries) {
        siguientesObservaciones[entrada.id] = {
          availability: entrada.availability,
          state: entrada.state,
          known_mask: entrada.known_mask,
          checked_at: entrada.audit.checked_at,
          boot_test: entrada.audit.boot_test,
        };
      }
      setSobrescriturasInstantanea(siguientesObservaciones);
      return {
        ok: true,
        message: `Loaded observations for ${resultado.updatedCount} resources; editable P/CDE policies preserved.`,
      };
    } catch (errorImportacion) {
      return {
        ok: false,
        message: errorImportacion instanceof Error ? errorImportacion.message : 'Failed to import status snapshot.',
      };
    }
  };

  const conmutarAprobacionReceta = (recetaId: string) => {
    setRecetas((previas) =>
      previas.map((r) => (r.id === recetaId ? { ...r, menu_ready: !r.menu_ready } : r)),
    );
  };

  const anadirRecetaPersonalizada = (receta: AuxRecipe) => {
    setRecetas((previas) => [receta, ...previas]);
    mostrarAviso(`Added structured iPXE recipe "${receta.id}" to components.ipxe.`);
  };

  const seleccionarDesdeWorkspace = (idRecurso: string) => {
    setRecursoSeleccionadoId(idRecurso);
    navegarASeccion('catalogue');
  };

  const navegacionActiva =
    navegacionPlana.find((item) => item.id === seccionActiva) || navegacionPlana[0];

  /** Bloque reutilizable de marca oficial `./aux`, portales `PXE>_`/`tec.*`, enlaces y artwork. */
  const renderContenidoBarraLateral = (esMovil: boolean) => (
    <>
      {/* Marca oficial AUX + selectores de portales reales (PXE>_ y tec.*) */}
      <div className="border-b border-[#DCE2DC] px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <a
            href="#crawler"
            aria-label="aux.1-s.es home"
            onClick={(evento) => {
              evento.preventDefault();
              navegarASeccion('crawler');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap"
          >
            <img
              src="/assets/aux-logo.png"
              alt="AUX official logo"
              width={32}
              height={32}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded object-contain shrink-0"
            />
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#17261F]">
              <span className="text-[#DE612C]">./</span>aux
            </span>
          </a>
          {esMovil ? (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMenuMovilAbierto(false)}
              className="rounded-md p-1.5 text-[#53645B] hover:bg-[#E7ECE7]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : (
            <span className="font-mono text-[10px] font-medium text-[#53645B]">1-s.es</span>
          )}
        </div>

        {/* Portales hermanos oficiales como enlaces reales <a> */}
        <div className="mt-3 flex items-center gap-2" aria-label="1-s.es sibling portals">
          <a
            href="http://pxe.1-s.es/"
            target="_blank"
            rel="noopener noreferrer"
            title="PXE>_ Netboot Portal (pxe.1-s.es)"
            className="inline-flex flex-1 items-center justify-center rounded border border-[#1E3B27] bg-[#06120A] px-2.5 py-1.5 text-xs tracking-wider text-[#57F578] transition-opacity hover:opacity-90 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-pxe)' }}
          >
            PXE&gt;_
          </a>
          <a
            href="https://tec.1-s.es/"
            target="_blank"
            rel="noopener noreferrer"
            title="TEC Community & Forums (tec.1-s.es)"
            className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-[#17261F] transition-colors hover:border-[#28523D] hover:text-[#28523D] whitespace-nowrap"
          >
            tec<span className="text-[#DE612C]">.*</span>
            <ExternalLink className="h-3 w-3 text-[#6B7C72]" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Navegación principal por enlaces reales <a href="#..."> organizados en 3 secciones */}
      <nav aria-label={esMovil ? 'Mobile navigation' : 'Main navigation'} className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {gruposNavegacion.map((grupo) => (
          <div key={grupo.codigo}>
            <p className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold tracking-wider text-[#62736A]">
              {grupo.codigo}
            </p>
            <div className="space-y-1">
              {grupo.elementos.map((item) => {
                const Icono = item.icon;
                const activo = seccionActiva === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    aria-current={activo ? 'page' : undefined}
                    onClick={(evento) => {
                      evento.preventDefault();
                      navegarASeccion(item.id);
                    }}
                    className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors ${
                      activo
                        ? 'bg-[#28523D] text-white'
                        : 'text-[#2F3E36] hover:bg-[#E7ECE7] hover:text-[#17261F]'
                    }`}
                  >
                    <Icono
                      className={`h-4 w-4 shrink-0 ${activo ? 'text-white' : 'text-[#53645B]'}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium leading-tight">{item.label}</span>
                      <span
                        className={`block truncate text-[11px] tabular-nums ${
                          activo ? 'text-white/80' : 'text-[#62736A]'
                        }`}
                      >
                        {item.subtitle}
                      </span>
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        ))}

        {/* Sección 03 · DESPLIEGUE — enlaces directos oficiales de aux.1-s.es */}
        <div>
          <p className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold tracking-wider text-[#62736A]">
            03 · DESPLIEGUE
          </p>
          <div className="space-y-1 text-xs">
            <a
              href="https://tec.1-s.es/forum.php"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-[#394A41] hover:bg-[#E7ECE7] hover:text-[#17261F]"
            >
              <span>TEC Forums</span>
              <ExternalLink className="h-3 w-3 text-[#6B7C72]" aria-hidden="true" />
            </a>
            <a
              href="https://github.com/1wise/aux.1-s.es"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-[#394A41] hover:bg-[#E7ECE7] hover:text-[#17261F]"
            >
              <span>GitHub · aux.1-s.es</span>
              <ExternalLink className="h-3 w-3 text-[#6B7C72]" aria-hidden="true" />
            </a>
            <a
              href="https://www.alawise.es/1-s"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-[#394A41] hover:bg-[#E7ECE7] hover:text-[#17261F]"
            >
              <span>1wise · alawise.es/1-s</span>
              <ExternalLink className="h-3 w-3 text-[#6B7C72]" aria-hidden="true" />
            </a>
            <button
              type="button"
              data-testid="sidebar-switch-standalone"
              onClick={() => cambiarModoEdicion('standalone')}
              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-medium text-[#28523D] hover:bg-[#E7ECE7]"
            >
              <span>aux.ask-jeeves.pro</span>
              <span className="font-mono text-[10px] text-[#53645B]">v{PHAROS_ASK_JEEVES.version}</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Pie oficial de la barra lateral con el retrato oficial aux-featured.webp y lema 1wise */}
      <div className="border-t border-[#DCE2DC] p-4 text-xs text-[#53645B] space-y-3">
        <figure className="space-y-1.5">
          <a
            href="/assets/aux-featured.webp"
            target="_blank"
            rel="noopener noreferrer"
            className="block overflow-hidden rounded-md border border-[#D4DDD5] bg-white"
            title="Open Blue Hibou and Red Robin Fantasy Tech Portrait (1254×1254 WebP)"
          >
            <img
              src="/assets/aux-featured.webp"
              alt="Blue Hibou and Red Robin Fantasy Tech Portrait — Gnomo, GNU, Tux, Blue Hibou and Red Robin"
              width={224}
              height={224}
              referrerPolicy="no-referrer"
              className="aspect-square w-full object-cover"
            />
          </a>
          <figcaption className="flex items-center justify-between gap-2 text-[11px] text-[#53645B]">
            <span className="truncate">Blue Hibou &amp; Red Robin</span>
            <a
              href="/assets/aux-featured.webp"
              download="aux-featured.webp"
              className="font-medium text-[#28523D] hover:underline whitespace-nowrap shrink-0"
            >
              WebP
            </a>
          </figcaption>
        </figure>

        <div>
          <p className="font-mono text-[11px] font-semibold text-[#17261F]">AUX {paqueteCatalogo.version}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-[#4E5F56]">
            Built to begin again. Open systems. Less friction.
          </p>
          <p className="mt-1 text-[10px] text-[#64756B]">
            A 1wise project · CC BY-NC-SA 4.0
          </p>
        </div>
      </div>
    </>
  );

  const esVistaIndependiente = modoEdicion === 'standalone' && seccionActiva === 'crawler';

  if (esVistaIndependiente) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] text-[#17261F] flex flex-col">
        {/* Barra superior de 3 zonas para el portal independiente aux.ask-jeeves.pro */}
        <header className="sticky top-0 z-20 h-14 border-b border-[#D7DFD8] bg-white/95 backdrop-blur-xs">
          <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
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
                alt="AUX logo"
                width={28}
                height={28}
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded object-contain shrink-0"
              />
              <span className="font-display text-xl font-extrabold tracking-tight text-[#17261F]">
                <span className="text-[#DE612C]">./</span>aux
              </span>
            </a>

            {/* Zona 2: Enlaces concisos en una sola línea */}
            <nav
              aria-label="Ask-Jeeves Crawler navigation"
              className="hidden md:flex items-center gap-6 text-sm"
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
              <a
                href="#workspace"
                data-testid="topbar-full-suite"
                onClick={(evento) => {
                  evento.preventDefault();
                  cambiarModoEdicion('suite');
                }}
                className="whitespace-nowrap shrink-0 text-[#53645B] transition-colors hover:text-[#17261F]"
              >
                Full AUX Suite
              </a>
            </nav>

            {/* Zona 3: Acción principal única */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMenuMovilAbierto((prev) => !prev)}
                className="rounded-md p-2 text-[#394A41] hover:bg-[#F1F4F1] md:hidden"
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
                Export catalog.json
              </button>
            </div>
          </div>
        </header>

        {/* Menú desplegable móvil en modo independiente */}
        {menuMovilAbierto && (
          <nav
            aria-label="Mobile Ask-Jeeves navigation"
            className="border-b border-[#D7DFD8] bg-white px-4 py-3 md:hidden"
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
              <button
                type="button"
                onClick={() => cambiarModoEdicion('suite')}
                className="rounded px-2.5 py-1.5 text-left font-medium text-[#28523D] hover:bg-[#F1F4F1]"
              >
                Open Full AUX Suite (aux.1-s.es)
              </button>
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
            editionMode={modoEdicion}
            onChangeEditionMode={cambiarModoEdicion}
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
              <span>· Ask-Jeeves Crawler v{PHAROS_ASK_JEEVES.version} · Catálogo AUX {versionCatalogo}</span>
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
                aux.1-s.es
              </a>
              <span>·</span>
              <a
                href="http://pxe.1-s.es/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#28523D] hover:underline"
              >
                pxe.1-s.es
              </a>
              <span>·</span>
              <a
                href="https://tec.1-s.es/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#28523D] hover:underline"
              >
                tec.1-s.es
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
              <button
                type="button"
                onClick={() => cambiarModoEdicion('suite')}
                className="font-sans font-medium text-[#28523D] hover:underline"
              >
                Open Full AUX Suite
              </button>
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

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#17261F] flex">
      {/* Barra lateral de escritorio (estética fiel a aux.1-s.es) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-[#D7DFD8] bg-[#F2F3EE]">
        {renderContenidoBarraLateral(false)}
      </aside>

      {/* Cajón de navegación móvil */}
      {menuMovilAbierto && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMenuMovilAbierto(false)}
            className="fixed inset-0 bg-black/30"
          />
          <aside className="relative z-50 flex w-72 max-w-[85vw] flex-col bg-[#F2F3EE] shadow-xl">
            {renderContenidoBarraLateral(true)}
          </aside>
        </div>
      )}

      {/* Columna principal de contenido */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#D7DFD8] bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMenuMovilAbierto(true)}
              className="rounded-md p-2 text-[#394A41] hover:bg-[#F1F4F1] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <a
                href="#crawler"
                onClick={(evento) => {
                  evento.preventDefault();
                  navegarASeccion('crawler');
                }}
                className="flex items-center gap-1.5 font-display font-bold text-[#17261F] lg:hidden whitespace-nowrap"
              >
                <img
                  src="/assets/aux-logo.png"
                  alt="AUX logo"
                  width={20}
                  height={20}
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 object-contain"
                />
                <span>
                  <span className="text-[#DE612C]">./</span>aux
                </span>
              </a>
              <a
                href="#workspace"
                onClick={(evento) => {
                  evento.preventDefault();
                  navegarASeccion('workspace');
                }}
                className="hidden font-mono text-xs text-[#6B7C72] hover:text-[#17261F] lg:inline whitespace-nowrap"
              >
                aux.1-s.es
              </a>
              <span className="text-[#A3B1A8]" aria-hidden="true">/</span>
              <span className="truncate font-medium text-[#17261F]">{navegacionActiva.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {entradasDescubiertas.length > 0 && (
              <span className="hidden font-mono text-xs text-[#1F6A44] sm:inline tabular-nums whitespace-nowrap">
                +{entradasDescubiertas.length} discovered
              </span>
            )}
            <button
              type="button"
              onClick={exportarCatalogoJson}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export catalog.json
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {seccionActiva === 'crawler' && (
            <CrawlerView
              bundle={paqueteRastreador}
              catalogVersion={versionCatalogo}
              entries={entradasCatalogo}
              recipes={recetas}
              weeklyProposal={propuestaSemanal}
              editionMode={modoEdicion}
              onChangeEditionMode={cambiarModoEdicion}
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
          )}

          {seccionActiva === 'workspace' && (
            <WorkspaceView
              version={versionCatalogo}
              updatedAt={propuestaSemanal?.updated_at || paqueteCatalogo.updated_at}
              auditCheckedAt={propuestaSemanal?.updated_at || paqueteCatalogo.audit_checked_at}
              auditCadence={paqueteCatalogo.audit_cadence}
              entries={entradasCatalogo}
              recipes={recetas}
              mirrors={paqueteCatalogo.mirrors}
              modifiedCount={idsModificados.size}
              onNavigate={navegarASeccion}
              onSelectResource={seleccionarDesdeWorkspace}
            />
          )}

          {seccionActiva === 'catalogue' && (
            <CatalogueView
              entries={entradasCatalogo}
              presets={paqueteCatalogo.policies}
              selectedId={recursoSeleccionadoId}
              modifiedIds={idsModificados}
              onSelectId={setRecursoSeleccionadoId}
              onUpdatePolicy={actualizarPolitica}
              onUpdatePriority={actualizarPrioridad}
              onResetPolicy={restablecerPolitica}
              onRecordBootEvidence={registrarEvidenciaArranque}
              onExportCatalog={exportarCatalogoJson}
              onExportStatus={exportarEstadoPublico}
              onImportStatus={importarInstantaneaEstado}
            />
          )}

          {seccionActiva === 'installer' && (
            <InstallerView
              catalogs={paqueteSoftware.catalogs}
              templates={paqueteSoftware.templates}
            />
          )}

          {seccionActiva === 'recipes' && (
            <RecipesView
              version={versionCatalogo}
              recipes={recetas}
              onToggleApproved={conmutarAprobacionReceta}
              onAddRecipe={anadirRecetaPersonalizada}
            />
          )}

          {seccionActiva === 'systems' && <SystemsView />}
        </main>

        <footer className="border-t border-[#E4EAE5] bg-white px-4 py-4 text-xs text-[#53645B] sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-2">
            <span>
              AUX Assist Suite · Catálogo AUX {versionCatalogo} · A 1wise project · Shared knowledge. Open minds. ·{' '}
              <a
                href={PHAROS_ASK_JEEVES.repositorioGit}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#28523D] hover:underline"
              >
                GitHub
              </a>
              {' · '}
              <a
                href={PHAROS_ASK_JEEVES.descargaZipUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#28523D] hover:underline"
              >
                Download ZIP
              </a>
              {' · '}
              <a
                href="https://www.alawise.es/1-s"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#28523D] hover:underline"
              >
                alawise.es/1-s
              </a>
            </span>
            <span className="font-mono text-[11px] tabular-nums">
              {entradasCatalogo.length} catalog resources · {paqueteRastreador.download_sources.length} sources · PASCDE 24-bit
            </span>
          </div>
        </footer>
      </div>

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
