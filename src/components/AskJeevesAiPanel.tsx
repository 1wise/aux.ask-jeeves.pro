/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 · MOTOR AI ASK-JEEVES + CATÁLOGO DE MODELOS (v0.1.7)
 * ============================================================================
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Consola unificada de los motores AI de `aux.ask-jeeves.pro` integrada con
 *   el catálogo oficial de modelos de `ask-jeeves.pro` (v0.1.7):
 *   - Perfil 1 (`local` · 1wise · Excalibur): 6 modelos locales GGUF
 *     (`Gemma 3 12B IT`, `Qwen3 4B`, `DeepSeek R1 7B`, `Ministral 3 8B`,
 *     `GPT-OSS 20B`, `Llama 3.1 8B Instruct`) con cuantización, RAM/disco y SHA-256.
 *   - Perfil 2 (`proveedor` · Origin API / Insert Coin): 7 familias oficiales
 *     (`GPT · OpenAI`, `Gemini · Google`, `Grok · xAI`, `Claude · Anthropic`,
 *     `Mistral · Mistral AI`, `DeepSeek · DeepSeek`, `Qwen · Alibaba Cloud`) con
 *     enlace a su catálogo de modelos, selector de modelo exacto, presupuesto de
 *     tokens y enlace seguro a la variable de entorno en servidor (sin exponer
 *     claves API en el navegador).
 *   - Tres modos operativos sobre los recursos del catálogo:
 *     `Crawler URL AI`, `iPXE Cookmaster AI` y `Catalog Advisor`.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - nous          (gr. νοῦς, motor AI)   : estado y ejecución de la consulta AI
 *   - coquus        (lat. cocinero)        : receta iPXE generada por Cookmaster AI
 *   - modus         (lat. modo operativo)  : crawler-url | ipxe-cookmaster | recommend
 *   - profilus      (lat. perfil modelo)   : local (1wise Excalibur) | proveedor (Origin API)
 * ============================================================================
 */

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coins,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Filter,
  Flame,
  Loader2,
  Plus,
  Radar,
  RotateCcw,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import {
  construirSnippetsCliente,
  convertirRecetaIaEnAuxRecipe,
  type CatalogoModelosRespuesta,
  type FiltroSugeridoIa,
  type LenguajeSnippetCliente,
  type ModeloLocalExcalibur,
  type ModoMotorIa,
  type PerfilModeloAskJeeves,
  type ProveedorApiOrigen,
  type RespuestaMotorIa,
  type SolicitudCurlClienteRespuesta,
} from '../lib/aiCatalog';
import type { AuxRecipe } from '../types/aux';
import type { CategoriaCatalogo } from '../lib/variants';
import { formatBytes } from '../lib/policy24';
import { AUX_CONFIG } from '../lib/edition';
import { copyToClipboard, downloadTextFile } from '../utils/download';

interface AskJeevesAiPanelProps {
  catalogVersion: string;
  totalResources: number;
  totalFamilies: number;
  onInspectAndCrawlEntry: (entryId: string) => void;
  onOpenUrlInRepair: (url: string) => void;
  onApplySuggestedFilter: (filtro: FiltroSugeridoIa) => void;
  onSaveCookedRecipe: (receta: AuxRecipe) => void;
}

const MODOS_MOTOR_IA: Array<{
  id: ModoMotorIa;
  rotulo: string;
  resumen: string;
  placeholder: string;
}> = [
  {
    id: 'crawler-url',
    rotulo: 'Crawler URL AI',
    resumen: 'Diagnose upstream URLs, discover sibling mirrors/variants, and plan C:1..C:3 sweeps across the catalog.',
    placeholder:
      'e.g. Find verified upstream URLs for Alpine and Debian arm64 or diagnose a broken rescue ISO link...',
  },
  {
    id: 'ipxe-cookmaster',
    rotulo: 'iPXE Cookmaster AI',
    resumen: 'Cook safe, structured #!ipxe netboot recipes grounded in AUX catalog entries, ready to save to components.ipxe.',
    placeholder:
      'e.g. Cook a safe iPXE recipe for Debian Testing x86_64 netboot or a Clonezilla rescue menu...',
  },
  {
    id: 'recommend',
    rotulo: 'Catalog Advisor',
    resumen: 'Search and compare entries across all catalog families.',
    placeholder:
      'e.g. Compare lightweight routers, firewalls, and minimal Linux servers for low-RAM hardware...',
  },
];

const CONSULTAS_EJEMPLO: Array<{ rotulo: string; consulta: string; modo: ModoMotorIa }> = [
  {
    rotulo: 'Crawler URL: Rescue x86_64',
    consulta: 'Find and plan a C:2 crawl for the best verified x86_64 disk rescue and cloning URLs in the catalog.',
    modo: 'crawler-url',
  },
  {
    rotulo: 'iPXE Cookmaster: Debian Testing',
    consulta: 'Cook a safe iPXE netboot recipe to boot Debian Testing on x86_64.',
    modo: 'ipxe-cookmaster',
  },
  {
    rotulo: 'iPXE Cookmaster: Alpine & Clonezilla',
    consulta: 'Prepare a lightweight iPXE recipe using Alpine netboot or Clonezilla iPXE menu from the catalog.',
    modo: 'ipxe-cookmaster',
  },
  {
    rotulo: 'Compare Routers & BSD',
    consulta: 'Compare verified router/firewall and BSD images available in the AUX catalog.',
    modo: 'recommend',
  },
];

const OPCIONES_CATEGORIA: Array<{ id: CategoriaCatalogo; rotulo: string }> = [
  { id: 'all', rotulo: 'All categories' },
  { id: 'linux-distros', rotulo: 'Linux Distros' },
  { id: 'rescue-tools', rotulo: 'Rescue & Tools' },
  { id: 'netboot-menus', rotulo: 'Netboot / iPXE' },
  { id: 'servers-routers', rotulo: 'Servers & Routers' },
  { id: 'bsd-alt', rotulo: 'BSD & Alt OS' },
  { id: 'windows-macos', rotulo: 'Windows & macOS' },
];

const LENGUAJES_CLIENTE: Array<{
  id: LenguajeSnippetCliente;
  rotulo: string;
  extension: string;
  mime: string;
}> = [
  { id: 'php', rotulo: 'PHP cURL', extension: 'php', mime: 'application/x-httpd-php;charset=utf-8' },
  { id: 'curl', rotulo: 'curl', extension: 'sh', mime: 'text/x-shellscript;charset=utf-8' },
  { id: 'html', rotulo: 'Ready HTML', extension: 'html', mime: 'text/html;charset=utf-8' },
  { id: 'java', rotulo: 'Java', extension: 'java', mime: 'text/x-java-source;charset=utf-8' },
];

/** Construye el estado inicial del catálogo de modelos desde `aux.config.json`. */
function construirCatalogoInicial(): CatalogoModelosRespuesta {
  const mc = AUX_CONFIG.model_catalog;
  return {
    version: mc.version,
    source_url: mc.source_url,
    updated_at: mc.updated_at,
    default_profile: (mc.default_profile === 'proveedor' ? 'proveedor' : 'local') as PerfilModeloAskJeeves,
    default_local_model_id: mc.default_local_model_id,
    default_api_family_id: mc.default_api_family_id,
    context_window_tokens: mc.context_window_tokens,
    min_context_tokens: mc.min_context_tokens,
    max_context_tokens_cap: mc.max_context_tokens_cap,
    min_output_tokens: mc.min_output_tokens,
    default_max_output_tokens: mc.default_max_output_tokens,
    max_output_tokens_cap: mc.max_output_tokens_cap,
    default_temperature: mc.default_temperature,
    min_temperature: mc.min_temperature,
    max_temperature: mc.max_temperature,
    default_top_p: mc.default_top_p,
    min_top_p: mc.min_top_p,
    max_top_p: mc.max_top_p,
    max_custom_instruction_chars: mc.max_custom_instruction_chars,
    reference_ram_gb: mc.reference_ram_gb,
    auto_engine_switch: mc.auto_engine_switch,
    service_policy: mc.service_policy,
    local_gateway: {
      url: mc.local_gateway_url,
      env_var: mc.local_gateway_env_var,
      token_configured: false,
    },
    local_models: mc.local_models as ModeloLocalExcalibur[],
    api_providers: mc.api_providers as ProveedorApiOrigen[],
  };
}

interface PreferenciasIaGuardadas {
  profile?: PerfilModeloAskJeeves;
  local_model_id?: string;
  api_family_id?: string;
  exact_models?: Record<string, string>;
  context_tokens?: number;
  max_output_tokens?: number;
  temperature?: number;
  top_p?: number;
  custom_instruction?: string;
  snippet_lang?: LenguajeSnippetCliente;
}

const CLAVE_PREFERENCIAS_IA = AUX_CONFIG.storage_keys.ai_preferences || 'aux81_ai_preferences_v1';

/** Lee preferencias NO secretas de AI desde localStorage (nunca almacena claves API). */
function leerPreferenciasIaGuardadas(): PreferenciasIaGuardadas {
  if (typeof window === 'undefined') return {};
  try {
    const crudo = window.localStorage.getItem(CLAVE_PREFERENCIAS_IA);
    if (!crudo) return {};
    const parsed = JSON.parse(crudo) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const salida: PreferenciasIaGuardadas = {};
    if (parsed.profile === 'local' || parsed.profile === 'proveedor') {
      salida.profile = parsed.profile;
    }
    if (typeof parsed.local_model_id === 'string' && parsed.local_model_id.trim()) {
      salida.local_model_id = parsed.local_model_id.trim();
    }
    if (typeof parsed.api_family_id === 'string' && parsed.api_family_id.trim()) {
      salida.api_family_id = parsed.api_family_id.trim();
    }
    if (parsed.exact_models && typeof parsed.exact_models === 'object' && !Array.isArray(parsed.exact_models)) {
      const mapa: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed.exact_models as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) mapa[k] = v.trim();
      }
      salida.exact_models = mapa;
    }
    if (typeof parsed.context_tokens === 'number' && Number.isFinite(parsed.context_tokens)) {
      salida.context_tokens = Math.round(parsed.context_tokens);
    }
    if (typeof parsed.max_output_tokens === 'number' && Number.isFinite(parsed.max_output_tokens)) {
      salida.max_output_tokens = Math.round(parsed.max_output_tokens);
    }
    if (typeof parsed.temperature === 'number' && Number.isFinite(parsed.temperature)) {
      salida.temperature = parsed.temperature;
    }
    if (typeof parsed.top_p === 'number' && Number.isFinite(parsed.top_p)) {
      salida.top_p = parsed.top_p;
    }
    if (typeof parsed.custom_instruction === 'string') {
      salida.custom_instruction = parsed.custom_instruction.slice(
        0,
        AUX_CONFIG.model_catalog.max_custom_instruction_chars,
      );
    }
    if (
      parsed.snippet_lang === 'curl' ||
      parsed.snippet_lang === 'html' ||
      parsed.snippet_lang === 'php' ||
      parsed.snippet_lang === 'java'
    ) {
      salida.snippet_lang = parsed.snippet_lang;
    }
    return salida;
  } catch {
    return {};
  }
}

/**
 * Panel de motores AI de Ask-Jeeves con selector de integración de modelos
 * sincronizado con el catálogo de `ask-jeeves.pro` v0.1.7 (`1wise` + `Origin API`).
 */
export function AskJeevesAiPanel({
  catalogVersion,
  totalResources,
  totalFamilies,
  onInspectAndCrawlEntry,
  onOpenUrlInRepair,
  onApplySuggestedFilter,
  onSaveCookedRecipe,
}: AskJeevesAiPanelProps) {
  const [usrLab,setUsrLab]=useState('')
  const [pwdLab,setPwdLab]=useState('')
  const [catalogoModelos, setCatalogoModelos] = useState<CatalogoModelosRespuesta>(construirCatalogoInicial);
  const [prefsIniciales] = useState<PreferenciasIaGuardadas>(leerPreferenciasIaGuardadas);
  const [profilusActivo, setProfilusActivo] = useState<PerfilModeloAskJeeves>(
    prefsIniciales.profile ?? catalogoModelos.default_profile,
  );
  const [modeloLocalId, setModeloLocalId] = useState<string>(() => {
    const guardado = prefsIniciales.local_model_id;
    return guardado && catalogoModelos.local_models.some((m) => m.id === guardado)
      ? guardado
      : catalogoModelos.default_local_model_id;
  });
  const [familiaApiId, setFamiliaApiId] = useState<string>(() => {
    const guardado = prefsIniciales.api_family_id;
    return guardado && catalogoModelos.api_providers.some((p) => p.id === guardado)
      ? guardado
      : catalogoModelos.default_api_family_id;
  });
  const [modeloExactoPorFamilia, setModeloExactoPorFamilia] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(catalogoModelos.api_providers.map((p) => [p.id, p.default_model])),
    ...(prefsIniciales.exact_models || {}),
  }));
  const [ventanaTokens, setVentanaTokens] = useState<number>(() => {
    const v = prefsIniciales.context_tokens;
    if (typeof v === 'number') {
      return Math.min(catalogoModelos.max_context_tokens_cap, Math.max(catalogoModelos.min_context_tokens, v));
    }
    return catalogoModelos.context_window_tokens;
  });
  const [maxSalidaTokens, setMaxSalidaTokens] = useState<number>(() => {
    const v = prefsIniciales.max_output_tokens;
    if (typeof v === 'number') {
      return Math.min(catalogoModelos.max_output_tokens_cap, Math.max(catalogoModelos.min_output_tokens, v));
    }
    return catalogoModelos.default_max_output_tokens;
  });
  const [temperatura, setTemperatura] = useState<number>(() => {
    const minT = catalogoModelos.min_temperature ?? AUX_CONFIG.model_catalog.min_temperature;
    const maxT = catalogoModelos.max_temperature ?? AUX_CONFIG.model_catalog.max_temperature;
    const defT = catalogoModelos.default_temperature ?? AUX_CONFIG.model_catalog.default_temperature;
    const v = prefsIniciales.temperature;
    return typeof v === 'number' ? Math.min(maxT, Math.max(minT, v)) : defT;
  });
  const [topP, setTopP] = useState<number>(() => {
    const minP = catalogoModelos.min_top_p ?? AUX_CONFIG.model_catalog.min_top_p;
    const maxP = catalogoModelos.max_top_p ?? AUX_CONFIG.model_catalog.max_top_p;
    const defP = catalogoModelos.default_top_p ?? AUX_CONFIG.model_catalog.default_top_p;
    const v = prefsIniciales.top_p;
    return typeof v === 'number' ? Math.min(maxP, Math.max(minP, v)) : defP;
  });
  const [directivaExtra, setDirectivaExtra] = useState<string>(prefsIniciales.custom_instruction ?? '');
  const [dialogoAjusteAbierto, setDialogoAjusteAbierto] = useState<boolean>(false);
  /** Opt-in explícito exigido cuando el operador decide usar Origin API (Insert Coin). */
  const [optInApiOrigen, setOptInApiOrigen] = useState<boolean>(false);

  const [consulta, setConsulta] = useState('');
  const [modusActivo, setModusActivo] = useState<ModoMotorIa>(
    (AUX_CONFIG.ai_engine.default_engine === 'ipxe-cookmaster' ||
    AUX_CONFIG.ai_engine.default_engine === 'recommend'
      ? AUX_CONFIG.ai_engine.default_engine
      : 'crawler-url') as ModoMotorIa,
  );
  const [categoriaFiltro, setCategoriaFiltro] = useState<CategoriaCatalogo>('all');
  const [arquitecturaFiltro, setArquitecturaFiltro] = useState('all');
  const [cargando, setCargando] = useState(false);
  const [errorIa, setErrorIa] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<RespuestaMotorIa | null>(null);
  const [copiadoIpxe, setCopiadoIpxe] = useState(false);
  const [envCopiada, setEnvCopiada] = useState<string | null>(null);
  const [recetaGuardadaId, setRecetaGuardadaId] = useState<string | null>(null);
  const [curlCliente, setCurlCliente] = useState<SolicitudCurlClienteRespuesta | null>(null);
  const [lenguajeSnippet, setLenguajeSnippet] = useState<LenguajeSnippetCliente>(
    prefsIniciales.snippet_lang ?? 'php',
  );
  const [construyendoCurl, setConstruyendoCurl] = useState(false);
  const [copiadoCurl, setCopiadoCurl] = useState(false);
  const [salidaCurlCruda, setSalidaCurlCruda] = useState('');
  const [validandoSalidaCurl, setValidandoSalidaCurl] = useState(false);

  // Persiste preferencias NO secretas en localStorage (modelo, familia, tokens, muestreo, formato)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload: PreferenciasIaGuardadas = {
        profile: profilusActivo,
        local_model_id: modeloLocalId,
        api_family_id: familiaApiId,
        exact_models: modeloExactoPorFamilia,
        context_tokens: ventanaTokens,
        max_output_tokens: maxSalidaTokens,
        temperature: temperatura,
        top_p: topP,
        custom_instruction: directivaExtra,
        snippet_lang: lenguajeSnippet,
      };
      window.localStorage.setItem(CLAVE_PREFERENCIAS_IA, JSON.stringify(payload));
    } catch {
      // Ignora cuotas o modos privados sin interrumpir el flujo
    }
  }, [
    profilusActivo,
    modeloLocalId,
    familiaApiId,
    modeloExactoPorFamilia,
    ventanaTokens,
    maxSalidaTokens,
    temperatura,
    topP,
    directivaExtra,
    lenguajeSnippet,
  ]);

  // Sincroniza disponibilidad real en servidor (GET /api/ai/models, sin secretos)
  useEffect(() => {
    let cancelado = false;
    fetch('/api/ai/models')
      .then((res) => (res.ok ? res.json() as Promise<CatalogoModelosRespuesta> : null))
      .then((datos: CatalogoModelosRespuesta | null) => {
        if (!cancelado && datos && Array.isArray(datos.local_models) && Array.isArray(datos.api_providers)) {
          setCatalogoModelos(datos);
        }
      })
      .catch(() => {
        // Conserva la copia embebida desde aux.config.json si falla la sonda
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const modoConfig = MODOS_MOTOR_IA.find((m) => m.id === modusActivo) || MODOS_MOTOR_IA[0];

  const modeloLocalActivo = useMemo(
    () =>
      catalogoModelos.local_models.find((m) => m.id === modeloLocalId) ||
      catalogoModelos.local_models[0],
    [catalogoModelos.local_models, modeloLocalId],
  );

  const proveedorApiActivo = useMemo(
    () =>
      catalogoModelos.api_providers.find((p) => p.id === familiaApiId) ||
      catalogoModelos.api_providers[0],
    [catalogoModelos.api_providers, familiaApiId],
  );

  const modeloExactoActual =
    modeloExactoPorFamilia[proveedorApiActivo.id] ?? proveedorApiActivo.default_model;

  const modelosDisponiblesProveedor = useMemo(() => {
    const lista = Array.isArray(proveedorApiActivo.available_models) && proveedorApiActivo.available_models.length > 0
      ? proveedorApiActivo.available_models
      : [proveedorApiActivo.default_model];
    return lista.includes(proveedorApiActivo.default_model)
      ? lista
      : [proveedorApiActivo.default_model, ...lista];
  }, [proveedorApiActivo]);

  const esModeloPersonalizado = !modelosDisponiblesProveedor.includes(modeloExactoActual);

  const requiereOptIn =
    profilusActivo === 'proveedor' &&
    catalogoModelos.service_policy.origin_api_opt_in_required &&
    !optInApiOrigen;

  const ejecutarConsultaIa = async (textoObjetivo: string, modoObjetivo: ModoMotorIa = modusActivo) => {
    const limpio = textoObjetivo.trim();
    if (limpio.length < AUX_CONFIG.ai_engine.min_query_chars) {
      setErrorIa('Enter a question or URL to run the Ask-Jeeves AI engine.');
      return;
    }
    if (requiereOptIn) {
      setErrorIa(
        '1wise offers only its hosted local models by default. Check the Insert Coin opt-in box above to route through your own Origin API provider.',
      );
      return;
    }

    setCargando(true);
    setErrorIa(null);
    setRecetaGuardadaId(null);

    try {
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...(profilusActivo==='local'&&usrLab&&pwdLab?
            {Authorization:'Basic '+btoa(String.fromCharCode(...new TextEncoder().encode(usrLab+':'+pwdLab)))}:{}) },
        body: JSON.stringify({
          query: limpio,
          mode: modoObjetivo,
          category: categoriaFiltro,
          architecture: arquitecturaFiltro,
          profile: profilusActivo,
          model_id: profilusActivo === 'local' ? modeloLocalActivo.id : undefined,
          family_id: profilusActivo === 'proveedor' ? proveedorApiActivo.id : undefined,
          exact_model: profilusActivo === 'proveedor' ? modeloExactoActual.trim() : undefined,
          context_tokens: profilusActivo === 'local' ? catalogoModelos.context_window_tokens : ventanaTokens,
          max_output_tokens: profilusActivo === 'local' ? Math.min(2048, maxSalidaTokens) : maxSalidaTokens,
          temperature: temperatura,
          top_p: topP,
          custom_instruction: directivaExtra.trim() || undefined,
          origin_api_opt_in: profilusActivo === 'proveedor' ? optInApiOrigen : false,
        }),
      });

      if (res.status === 401 || (profilusActivo === 'local' && res.status === 403)) {
        throw new Error('El laboratorio requiere el usuario y la contraseña Basic de Jeeves.');
      }
      const texto = await res.text();
      let datos: (RespuestaMotorIa & { error?: string }) | null = null;
      try {
        datos = texto ? (JSON.parse(texto) as RespuestaMotorIa & { error?: string }) : null;
      } catch {
        throw new Error(
          `AI API (/api/ai/ask) returned non-JSON HTTP ${res.status}. Ensure the AUX Node server (npm start) is running.`,
        );
      }
      if (!res.ok || !datos) {
        throw new Error(datos?.error || `AI engine returned HTTP ${res.status}.`);
      }

      setRespuesta(datos);
    } catch (error) {
      setErrorIa(error instanceof Error ? error.message : 'Unable to reach Ask-Jeeves AI engine.');
    } finally {
      setCargando(false);
    }
  };

  const manejarEnvio = (evento: React.FormEvent) => {
    evento.preventDefault();
    void ejecutarConsultaIa(consulta, modusActivo);
  };

  const copiarRecetaCocinada = async () => {
    if (!respuesta?.cooked_recipe) return;
    const ok = await copyToClipboard(respuesta.cooked_recipe.commands);
    if (ok) {
      setCopiadoIpxe(true);
      setTimeout(() => setCopiadoIpxe(false), 2000);
    }
  };

  const construirCurlCliente = async () => {
    if (requiereOptIn) {
      setErrorIa(
        '1wise offers only its hosted local models by default. Check the Insert Coin opt-in box above to build a client-side Origin API curl request.',
      );
      return;
    }

    setConstruyendoCurl(true);
    setErrorIa(null);

    try {
      const res = await fetch('/api/ai/client-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: consulta.trim(),
          mode: modusActivo,
          category: categoriaFiltro,
          architecture: arquitecturaFiltro,
          profile: profilusActivo,
          model_id: profilusActivo === 'local' ? modeloLocalActivo.id : undefined,
          family_id: profilusActivo === 'proveedor' ? proveedorApiActivo.id : undefined,
          exact_model: profilusActivo === 'proveedor' ? modeloExactoActual.trim() : undefined,
          max_output_tokens: profilusActivo === 'local' ? Math.min(2048, maxSalidaTokens) : maxSalidaTokens,
          temperature: temperatura,
          top_p: topP,
          custom_instruction: directivaExtra.trim() || undefined,
          origin_api_opt_in: profilusActivo === 'proveedor' ? optInApiOrigen : false,
        }),
      });
      const texto = await res.text();
      let datos: (SolicitudCurlClienteRespuesta & { error?: string }) | null = null;
      try {
        datos = texto ? (JSON.parse(texto) as SolicitudCurlClienteRespuesta & { error?: string }) : null;
      } catch {
        throw new Error(
          `Client request API (/api/ai/client-request) returned non-JSON HTTP ${res.status}. Ensure the AUX Node server is running.`,
        );
      }
      if (!res.ok || !datos) {
        throw new Error(datos?.error || `Unable to build client curl (HTTP ${res.status}).`);
      }
      setCurlCliente(datos);
    } catch (error) {
      setErrorIa(error instanceof Error ? error.message : 'Unable to build client curl request.');
    } finally {
      setConstruyendoCurl(false);
    }
  };

  const descargarArchivoCliente = (
    codigo: string,
    lenguaje: LenguajeSnippetCliente,
    etiquetaModelo: string,
  ) => {
    const meta = LENGUAJES_CLIENTE.find((l) => l.id === lenguaje) || LENGUAJES_CLIENTE[0];
    const slug = etiquetaModelo
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    downloadTextFile(`ask-jeeves-${slug || 'client'}.${meta.extension}`, codigo, meta.mime);
  };

  const copiarComandoCurl = async () => {
    if (!curlCliente) return;
    const codigoActivo = curlCliente.snippets?.[lenguajeSnippet] || curlCliente.curl_command;
    const ok = await copyToClipboard(codigoActivo);
    if (ok) {
      setCopiadoCurl(true);
      setTimeout(() => setCopiadoCurl(false), 2000);
    }
  };

  const validarSalidaCurlCliente = async () => {
    const crudo = salidaCurlCruda.trim();
    if (crudo.length < 2) {
      setErrorIa('Paste the JSON output from your client-side curl command first.');
      return;
    }

    setValidandoSalidaCurl(true);
    setErrorIa(null);
    setRecetaGuardadaId(null);

    try {
      const res = await fetch('/api/ai/validate-response', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_output: crudo,
          mode: curlCliente?.mode || modusActivo,
          profile: curlCliente?.profile || profilusActivo,
          family_id: curlCliente?.family_id || proveedorApiActivo.id,
          provider_label: curlCliente?.provider_label || `${proveedorApiActivo.name} · ${proveedorApiActivo.provider} (Client curl)`,
          model: curlCliente?.model || modeloExactoActual || proveedorApiActivo.default_model,
          candidates_considered: curlCliente?.candidates_considered,
        }),
      });
      const texto = await res.text();
      let datos: (RespuestaMotorIa & { error?: string }) | null = null;
      try {
        datos = texto ? (JSON.parse(texto) as RespuestaMotorIa & { error?: string }) : null;
      } catch {
        throw new Error(
          `Validation API (/api/ai/validate-response) returned non-JSON HTTP ${res.status}. Ensure the AUX Node server is running.`,
        );
      }
      if (!res.ok || !datos) {
        throw new Error(datos?.error || `Validation failed (HTTP ${res.status}).`);
      }
      setRespuesta(datos);
    } catch (error) {
      setErrorIa(error instanceof Error ? error.message : 'Unable to validate client curl response.');
    } finally {
      setValidandoSalidaCurl(false);
    }
  };

  const guardarRecetaCocinada = () => {
    if (!respuesta?.cooked_recipe) return;
    const auxRecipe = convertirRecetaIaEnAuxRecipe(respuesta.cooked_recipe);
    onSaveCookedRecipe(auxRecipe);
    setRecetaGuardadaId(auxRecipe.id);
    // Solo archivamos en el registro compartido los menús cocinados con 1wise;
    // si paga el cliente (Origin API / Insert Coin), no es cosa nuestra y queda solo local.
    if (respuesta.profile === 'local') {
      void fetch('/api/registry/menus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billing_owner: 'service',
          profile: respuesta.profile,
          model: respuesta.model,
          origin: 'aux-local-ai',
          recipe: respuesta.cooked_recipe,
        }),
      }).catch(() => {
        // Conserva la receta guardada localmente en el navegador
      });
    }
  };

  const proveedoresConfigurados = catalogoModelos.api_providers.filter((p) => p.configured).length;

  return (
    <div className="space-y-5">
      {/* Bloque 1: Selector de integración de modelos del catálogo ask-jeeves.pro v0.1.7 */}
      <section
        data-testid="ask-jeeves-model-catalog"
        className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE5] pb-4">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#28523D]">
              ASK-JEEVES.PRO MODEL INTEGRATION CATALOG · v{catalogoModelos.version} ({catalogoModelos.updated_at})
            </p>
            <h2 className="mt-1 text-base font-bold tracking-[-0.015em] text-[#17261F]">
              1wise Embedded Models (Included) &amp; Optional Origin API (Insert Coin)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              Synced with{' '}
              <a
                href={catalogoModelos.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#28523D] hover:underline"
              >
                ask-jeeves.pro
              </a>{' '}
              — 1wise offers only its <strong>{catalogoModelos.local_models.length}</strong> hosted Excalibur models by
              default (no project-funded third-party APIs). Users who opt into Origin API can run the grounded request
              directly from their own client via <code className="font-mono text-[#17261F]">curl</code> using their
              local key, or configure it on their own self-hosted server.
            </p>
          </div>

          <div
            className="inline-flex rounded-md bg-[#EEF2EE] p-1"
            role="tablist"
            aria-label="Ask-Jeeves model profile"
          >
            <button
              type="button"
              role="tab"
              aria-selected={profilusActivo === 'local'}
              data-testid="model-profile-local"
              onClick={() => setProfilusActivo('local')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                profilusActivo === 'local'
                  ? 'bg-white text-[#17261F] shadow-xs'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              1wise Models · Included ({catalogoModelos.local_models.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={profilusActivo === 'proveedor'}
              data-testid="model-profile-proveedor"
              onClick={() => setProfilusActivo('proveedor')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                profilusActivo === 'proveedor'
                  ? 'bg-white text-[#17261F] shadow-xs'
                  : 'text-[#53645B] hover:text-[#17261F]'
              }`}
            >
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              Origin API · Insert Coin Opt-In ({catalogoModelos.api_providers.length})
            </button>
          </div>
        </div>

        {/* Perfil 1: 6 modelos embebidos alojados por 1wise · Excalibur */}
        {profilusActivo === 'local' ? (
          <div className="space-y-4">
            <fieldset className="flex flex-wrap items-center gap-2 text-sm">
              <legend className="mb-2 font-semibold">Acceso a aux.ask-jeeves.pro · solo en memoria</legend>
              <input aria-label="Usuario de Jeeves" placeholder="Usuario" value={usrLab} onChange={e=>setUsrLab(e.target.value)} maxLength={128} autoComplete="off" className="rounded border border-[#c6d1c8] px-3 py-2"/>
              <input aria-label="Contraseña de Jeeves" type="password" placeholder="Contraseña" value={pwdLab} onChange={e=>setPwdLab(e.target.value)} maxLength={512} autoComplete="off" className="rounded border border-[#c6d1c8] px-3 py-2"/>
              <button type="button" onClick={()=>{setUsrLab('');setPwdLab('')}} className="underline">Borrar acceso</button>
            </fieldset>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="block min-w-[260px] flex-1 max-w-md text-[11px] font-medium text-[#53645B]">
                1wise Embedded Model (Excalibur)
                <select
                  data-testid="local-model-select"
                  value={modeloLocalActivo.id}
                  onChange={(e) => setModeloLocalId(e.target.value)}
                  className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17261F] focus:border-[#28523D] focus:outline-none"
                >
                  {catalogoModelos.local_models.map((modelo) => (
                    <option key={modelo.id} value={modelo.id}>
                      {modelo.name} · {modelo.quantization}
                      {modelo.ram_gb ? ` (${modelo.ram_gb.join('–')} GB RAM)` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <span className="font-mono text-[11px] text-[#53645B]">
                Selection saved locally in browser memory (no API keys stored)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {catalogoModelos.local_models.map((modelo) => {
                const activo = modelo.id === modeloLocalActivo.id;
                return (
                  <button
                    key={modelo.id}
                    type="button"
                    aria-pressed={activo}
                    data-testid={`local-model-${modelo.id}`}
                    onClick={() => setModeloLocalId(modelo.id)}
                    className={`flex flex-col items-start rounded-md border p-3 text-left transition-colors ${
                      activo
                        ? 'border-[#28523D] bg-[#ECF3EE] text-[#17261F]'
                        : 'border-[#DCE2DC] bg-[#FAFBF9] text-[#2F3E36] hover:border-[#9EB2A4] hover:bg-white'
                    }`}
                  >
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#53645B]">
                      {modelo.family}
                    </span>
                    <span className="mt-0.5 text-xs font-semibold leading-snug text-[#17261F]">
                      {modelo.short_name}
                    </span>
                    <span className="mt-1.5 font-mono text-[11px] text-[#28523D]">
                      {modelo.quantization}
                      {modelo.ram_gb ? ` · ${modelo.ram_gb.join('–')} GB` : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Ficha técnica del modelo local seleccionado + presupuesto de salida */}
            <div className="grid grid-cols-1 gap-4 rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-4 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#17261F]">
                    {modeloLocalActivo.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#28523D]">
                    {modeloLocalActivo.quantization} · {modeloLocalActivo.gguf_file}
                  </span>
                </div>
                <p className="text-xs text-[#53645B]">
                  Offered directly by 1wise on Excalibur ({catalogoModelos.reference_ram_gb} GB reference RAM ·{' '}
                  {catalogoModelos.context_window_tokens.toLocaleString('en-US')} token window).{' '}
                  {modeloLocalActivo.ram_gb && modeloLocalActivo.disk_gb
                    ? `Est. ${modeloLocalActivo.ram_gb.join('–')} GB RAM · ${modeloLocalActivo.disk_gb} GB disk · ${modeloLocalActivo.license || 'declared'}.`
                    : 'La disponibilidad se comprueba en cada consulta.'}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#53645B]">
                  <span>
                    API del crawler · <span className="text-[#17261F]">{catalogoModelos.local_gateway.url}</span>
                  </span>
                  <span>
                    SHA-256:{' '}
                    <span className="text-[#17261F]">
                      {modeloLocalActivo.sha256 ? `${modeloLocalActivo.sha256.slice(0, 16)}…` : 'Pending catalog entry'}
                    </span>
                  </span>
                  {modeloLocalActivo.file_url && (
                    <a
                      href={modeloLocalActivo.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-sans font-medium text-[#28523D] hover:underline"
                    >
                      GGUF Source
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-2 border-t border-[#E4EAE5] pt-3 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <label className="block text-[11px] font-medium text-[#53645B]">
                  {profilusActivo === 'local' ? 'Salida local (128–2048 tokens)' : 'Salida máxima (tokens)'}
                  <input
                    type="number"
                    min={catalogoModelos.min_output_tokens}
                    max={2048}
                    value={profilusActivo === 'local' ? Math.min(2048, maxSalidaTokens) : maxSalidaTokens}
                    onChange={(e) =>
                      setMaxSalidaTokens(Number(e.target.value) || catalogoModelos.default_max_output_tokens)
                    }
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:outline-none"
                  />
                </label>
                <p className="text-[11px] text-[#53645B]">
                  Los 4096 tokens incluyen la plantilla, la consulta, las referencias y la respuesta. El servidor ajusta la salida al espacio libre.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* Perfil 2: 7 familias oficiales de Origin API ("Insert Coin" — Opt-In explícito requerido) */
          <div className="space-y-4">
            {/* Puerta de opt-in explícito: 1wise ofrece solo sus modelos locales */}
            <label
              data-testid="origin-api-opt-in-box"
              className={`flex items-start gap-3 rounded-md border p-3.5 text-xs transition-colors cursor-pointer ${
                optInApiOrigen
                  ? 'border-[#28523D] bg-[#ECF3EE] text-[#17261F]'
                  : 'border-[#E1C8A0] bg-[#FDF9F1] text-[#3E2E14]'
              }`}
            >
              <input
                type="checkbox"
                data-testid="origin-api-opt-in-checkbox"
                checked={optInApiOrigen}
                onChange={(e) => setOptInApiOrigen(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#8F7A53] accent-[#28523D]"
              />
              <span>
                <strong className="font-semibold">Insert Coin Opt-In (Own Key &amp; Private):</strong> 1wise offers only its
                hosted local models and never funds third-party API calls. I explicitly opt in to use my own Origin API
                key — either by running the generated grounded <code className="font-mono">curl</code> directly from my
                client shell (<code className="font-mono">${proveedorApiActivo.api_key_env_var}</code>) or via my
                self-hosted server. Client-paid Origin API requests and menus are <strong>never logged</strong> in the AUX
                registry (if you pay for it, it stays yours).
              </span>
            </label>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
              {catalogoModelos.api_providers.map((prov) => {
                const activo = prov.id === proveedorApiActivo.id;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    aria-pressed={activo}
                    data-testid={`api-provider-${prov.id}`}
                    onClick={() => setFamiliaApiId(prov.id)}
                    className={`flex flex-col items-start rounded-md border p-3 text-left transition-colors ${
                      activo
                        ? 'border-[#28523D] bg-[#ECF3EE] text-[#17261F]'
                        : 'border-[#DCE2DC] bg-[#FAFBF9] text-[#2F3E36] hover:border-[#9EB2A4] hover:bg-white'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#17261F]">{prov.name}</span>
                      <span
                        className={`font-mono text-[10px] font-medium ${
                          prov.configured ? 'text-[#1F6A44]' : 'text-[#73847A]'
                        }`}
                      >
                        {prov.configured ? 'Ready' : 'Env'}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[11px] text-[#53645B] truncate w-full">
                      {prov.provider}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Panel de configuración del proveedor Origin API seleccionado (sin inputs de clave en navegador) */}
            <div className="rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#17261F]">
                    {proveedorApiActivo.name} · {proveedorApiActivo.provider}{' '}
                    <span className="font-mono text-[11px] font-normal text-[#53645B]">
                      ({proveedorApiActivo.protocol})
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#53645B]">
                    Owner: <span className="font-mono text-[#17261F]">{catalogoModelos.service_policy.origin_api_key_owner}</span>{' '}
                    · Modes: <code className="font-mono text-[#17261F]">client_curl</code> &amp;{' '}
                    <code className="font-mono text-[#17261F]">self_hosted_server_env</code> (documented in{' '}
                    <code className="font-mono text-[#17261F]">aux.config.json</code>). Your key stays in your own shell
                    or server — never typed into this browser.
                  </p>
                </div>
                <a
                  href={proveedorApiActivo.catalog_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-white px-2.5 py-1 text-xs font-medium text-[#28523D] hover:border-[#28523D]"
                >
                  Official {proveedorApiActivo.name} Models
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-[11px] font-medium text-[#53645B]">
                  Origin API Provider
                  <select
                    data-testid="api-provider-select"
                    value={proveedorApiActivo.id}
                    onChange={(e) => setFamiliaApiId(e.target.value)}
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17261F] focus:border-[#28523D] focus:outline-none"
                  >
                    {catalogoModelos.api_providers.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.name} · {prov.provider} ({prov.configured ? 'Server ready' : 'Client / Env'})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-[11px] font-medium text-[#53645B]">
                  Available Model ({modelosDisponiblesProveedor.length})
                  <select
                    data-testid="api-model-select"
                    value={esModeloPersonalizado ? '__custom__' : modeloExactoActual}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') return;
                      setModeloExactoPorFamilia((prev) => ({
                        ...prev,
                        [proveedorApiActivo.id]: val,
                      }));
                    }}
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:outline-none"
                  >
                    {modelosDisponiblesProveedor.map((slug) => (
                      <option key={slug} value={slug}>
                        {slug}
                        {slug === proveedorApiActivo.default_model ? ' (default)' : ''}
                      </option>
                    ))}
                    <option value="__custom__">Custom model ID...</option>
                  </select>
                </label>

                <label className="block text-[11px] font-medium text-[#53645B]">
                  Exact Model Slug
                  <input
                    type="text"
                    data-testid="api-exact-model-input"
                    value={modeloExactoActual}
                    onChange={(e) =>
                      setModeloExactoPorFamilia((prev) => ({
                        ...prev,
                        [proveedorApiActivo.id]: e.target.value,
                      }))
                    }
                    placeholder={proveedorApiActivo.default_model}
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-medium text-[#53645B]">
                    Context Window
                    <input
                      type="number"
                      min={catalogoModelos.min_context_tokens}
                      max={catalogoModelos.max_context_tokens_cap}
                      value={ventanaTokens}
                      onChange={(e) =>
                        setVentanaTokens(Number(e.target.value) || catalogoModelos.context_window_tokens)
                      }
                      className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:outline-none"
                    />
                  </label>

                  <label className="block text-[11px] font-medium text-[#53645B]">
                    Max Output
                    <input
                      type="number"
                      min={catalogoModelos.min_output_tokens}
                      max={catalogoModelos.max_output_tokens_cap}
                      value={maxSalidaTokens}
                      onChange={(e) =>
                        setMaxSalidaTokens(Number(e.target.value) || catalogoModelos.default_max_output_tokens)
                      }
                      className="mt-1 w-full rounded border border-[#C6D1C8] bg-white px-2 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              <details className="space-y-2 border-t border-[#E4EAE5] pt-3">
                <summary className="cursor-pointer text-sm font-semibold">Código opcional para clientes externos</summary>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#53645B]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#17261F]">
                    <Terminal className="h-3.5 w-3.5 text-[#28523D]" aria-hidden="true" />
                    PHP, cURL, HTML y Java · Mantén la clave fuera del código compartido.
                  </span>
                  <div className="flex items-center gap-2">
                    <div
                      className="inline-flex rounded bg-[#EEF2EE] p-0.5"
                      role="tablist"
                      aria-label="Client snippet language"
                    >
                      {LENGUAJES_CLIENTE.map((lang) => (
                        <button
                          key={lang.id}
                          type="button"
                          role="tab"
                          aria-selected={lenguajeSnippet === lang.id}
                          data-testid={`snippet-lang-${lang.id}`}
                          onClick={() => setLenguajeSnippet(lang.id)}
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                            lenguajeSnippet === lang.id
                              ? 'bg-white text-[#17261F] shadow-xs'
                              : 'text-[#53645B] hover:text-[#17261F]'
                          }`}
                        >
                          {lang.rotulo}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {(() => {
                  const modelo = modeloExactoActual.trim() || proveedorApiActivo.default_model;
                  const preguntaVista =
                    consulta.trim() || 'Find verified Alpine and Debian netboot URLs for x86_64';
                  const generados = construirSnippetsCliente({
                    profile: 'proveedor',
                    mode: modusActivo,
                    query: preguntaVista,
                    category: categoriaFiltro,
                    architecture: arquitecturaFiltro,
                    model: modelo,
                    maxOutputTokens: maxSalidaTokens,
                    temperature: temperatura,
                    topP,
                    customInstruction: directivaExtra,
                    systemInstruction: `Ask-Jeeves AI Engine (${modusActivo}) grounded on AUX catalog ${catalogVersion}.`,
                    inputJson: JSON.stringify({ user_query: preguntaVista, engine_mode: modusActivo }),
                    publicOrigin: AUX_CONFIG.edition.public_origin,
                    anthropicApiVersion: AUX_CONFIG.model_catalog.anthropic_api_version,
                    geminiRestPathTemplate: AUX_CONFIG.model_catalog.gemini_rest_path_template,
                    provider: proveedorApiActivo,
                  });
                  const codigoRapido = generados.snippets[lenguajeSnippet];
                  const metaLang =
                    LENGUAJES_CLIENTE.find((l) => l.id === lenguajeSnippet) || LENGUAJES_CLIENTE[0];

                  return (
                    <div className="rounded-md border border-[#1E3B27] bg-[#0B1710] p-2.5 space-y-2">
                      <pre className="max-h-52 overflow-auto font-mono text-[11px] leading-relaxed text-[#D8F3DC]">
                        {codigoRapido}
                      </pre>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          data-testid="download-digested-html-button"
                          onClick={() =>
                            descargarArchivoCliente(
                              generados.snippets[lenguajeSnippet],
                              lenguajeSnippet,
                              `${proveedorApiActivo.id}-${modelo}`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded bg-[#28523D] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E3F2E]"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          Download {metaLang.rotulo} (.{metaLang.extension})
                        </button>
                        <button
                          type="button"
                          data-testid="copy-quick-client-snippet"
                          onClick={async () => {
                            const ok = await copyToClipboard(codigoRapido);
                            if (ok) {
                              setEnvCopiada(`${proveedorApiActivo.api_key_env_var}:${lenguajeSnippet}`);
                              setTimeout(
                                () =>
                                  setEnvCopiada((prev) =>
                                    prev === `${proveedorApiActivo.api_key_env_var}:${lenguajeSnippet}`
                                      ? null
                                      : prev,
                                  ),
                                2000,
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#2F5A3F] bg-[#13291C] px-2.5 py-1 text-[11px] font-medium text-[#D8F3DC] hover:bg-[#1B3A28]"
                        >
                          {envCopiada === `${proveedorApiActivo.api_key_env_var}:${lenguajeSnippet}` ? (
                            <>
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Copied {metaLang.rotulo}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              Copy {metaLang.rotulo}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={construyendoCurl || requiereOptIn}
                          data-testid="provider-card-build-curl-button"
                          onClick={() => void construirCurlCliente()}
                          className="inline-flex items-center gap-1 rounded border border-[#2F5A3F] bg-[#13291C] px-2.5 py-1 text-[11px] font-medium text-[#D8F3DC] hover:bg-[#1B3A28] disabled:opacity-50"
                        >
                          <Terminal className="h-3 w-3" aria-hidden="true" />
                          Embed Live AUX Catalog
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </details>
            </div>
          </div>
        )}
      </section>

      {/* Bloque 2: Cabecera y selector de motores AI Ask-Jeeves (Crawler URL AI · iPXE Cookmaster AI) */}
      <section className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE5] pb-4">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold text-[#28523D]">
              ASK-JEEVES AI ENGINES · CRAWLER URL AI · IPXE COOKMASTER AI
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-[-0.015em] text-[#17261F]">
              Crawler URL AI &amp; iPXE Cookmaster AI ({totalResources} resources · {totalFamilies} families)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              {modoConfig.resumen} Active model:{' '}
              <span className="font-mono font-semibold text-[#17261F]">
                {profilusActivo === 'local'
                  ? `${modeloLocalActivo.short_name} · 1wise Excalibur`
                  : `${modeloExactoActual || proveedorApiActivo.default_model} · ${proveedorApiActivo.provider}`}
              </span>
              . Every answer is validated server-side against{' '}
              <span className="font-mono text-[#17261F]">Datos del catálogo · {catalogVersion}</span>.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap gap-1 rounded-md bg-[#EEF2EE] p-1"
            role="group"
            aria-label="Ask-Jeeves AI engine mode"
          >
            {MODOS_MOTOR_IA.map((modo) => (
              <button
                key={modo.id}
                type="button"
                data-testid={`ai-mode-${modo.id}`}
                onClick={() => setModusActivo(modo.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  modusActivo === modo.id
                    ? 'bg-white text-[#17261F] shadow-xs'
                    : 'text-[#53645B] hover:text-[#17261F]'
                }`}
              >
                {modo.rotulo}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={manejarEnvio} className="space-y-3">
          {profilusActivo === 'local' && (
            <p className="text-sm text-[#28523D]" role="status">
              Consulta directa a {modeloLocalActivo.name}. El navegador solicitará el acceso del laboratorio.
              La respuesta aparecerá aquí. La exportación de código es opcional.
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-6">
              <label htmlFor="ask-jeeves-ai-input" className="sr-only">
                Ask Crawler URL AI or iPXE Cookmaster AI
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7C72]"
                  aria-hidden="true"
                />
                <input
                  id="ask-jeeves-ai-input"
                  data-testid="ai-query-input"
                  type="text"
                  value={consulta}
                  onChange={(evento) => setConsulta(evento.target.value)}
                  placeholder={modoConfig.placeholder}
                  className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] py-2.5 pl-9 pr-3 text-sm text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="ask-jeeves-ai-category" className="sr-only">
                Restrict category
              </label>
              <select
                id="ask-jeeves-ai-category"
                value={categoriaFiltro}
                onChange={(evento) => setCategoriaFiltro(evento.target.value as CategoriaCatalogo)}
                className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2.5 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
              >
                {OPCIONES_CATEGORIA.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.rotulo}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-12 flex flex-wrap gap-2">
              <label htmlFor="ask-jeeves-ai-arch" className="sr-only">
                Restrict architecture
              </label>
              <select
                id="ask-jeeves-ai-arch"
                value={arquitecturaFiltro}
                onChange={(evento) => setArquitecturaFiltro(evento.target.value)}
                className="min-w-0 flex-1 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-2.5 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
              >
                <option value="all">Any arch</option>
                <option value="x86_64">x86_64</option>
                <option value="aarch64">aarch64</option>
                <option value="i386">i386</option>
              </select>

              <button
                type="button"
                data-testid="open-fine-tune-dialog"
                onClick={() => setDialogoAjusteAbierto(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] hover:bg-[#ECF3EE] whitespace-nowrap shrink-0"
                title="Fine-tune temperature, top-p, token limits, and custom request directives"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#28523D]" aria-hidden="true" />
                Fine-Tune
              </button>

              <button
                type="button"
                disabled={construyendoCurl || requiereOptIn}
                hidden={profilusActivo === 'local'}
                style={profilusActivo === 'local' ? { display: 'none' } : undefined}
                data-testid="ai-build-curl-button"
                onClick={() => void construirCurlCliente()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-2.5 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] disabled:opacity-60 whitespace-nowrap shrink-0"
                title="Build catalog-grounded client snippets in curl, HTML/JS, PHP, and Java"
              >
                {construyendoCurl ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Exportar código
              </button>

              <button
                type="submit"
                disabled={cargando || requiereOptIn}
                data-testid="ai-submit-button"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {cargando ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : modusActivo === 'ipxe-cookmaster' ? (
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {cargando ? 'Consultando…' : modusActivo === 'ipxe-cookmaster' ? 'Preparar iPXE' : 'Consultar en la web'}
              </button>
            </div>
          </div>

          {/* Quick prompts for Crawler URL AI & iPXE Cookmaster AI */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-[#53645B]">Examples:</span>
            {CONSULTAS_EJEMPLO.map((ejemplo) => (
              <button
                key={ejemplo.rotulo}
                type="button"
                disabled={cargando}
                onClick={() => {
                  setConsulta(ejemplo.consulta);
                  setModusActivo(ejemplo.modo);
                  void ejecutarConsultaIa(ejemplo.consulta, ejemplo.modo);
                }}
                className="rounded border border-[#D7DFD8] bg-[#FAFBF9] px-2.5 py-1 text-xs text-[#2F3E36] hover:border-[#28523D] hover:bg-[#ECF3EE] disabled:opacity-50"
              >
                {ejemplo.rotulo}
              </button>
            ))}
          </div>
        </form>

        {errorIa && (
          <div
            role="alert"
            data-testid="ai-error-banner"
            className="rounded-md border border-[#E5BCB5] bg-[#FFF5F3] px-4 py-3 text-xs text-[#8C2D1F]"
          >
            {errorIa}
          </div>
        )}

        {/* Panel de solicitud de cliente (curl / HTML / PHP / Java) + validación de respuesta */}
        {curlCliente && (
          <div
            data-testid="client-curl-panel"
            className="rounded-lg border border-[#C6D1C8] bg-[#FAFBF9] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#28523D]">
                  CLIENT-SIDE REQUEST ({lenguajeSnippet.toUpperCase()}) · {curlCliente.provider_label} · {curlCliente.model}
                </p>
                <p className="mt-0.5 text-xs text-[#53645B]">
                  Grounded with {curlCliente.candidates_considered} real AUX candidates out of{' '}
                  {curlCliente.catalog_total}. Copy into your shell, HTML/JS, PHP, or Java client with your own{' '}
                  <code className="font-mono text-[#17261F]">{curlCliente.env_var}</code>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded bg-[#EEF2EE] p-0.5">
                  {LENGUAJES_CLIENTE.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setLenguajeSnippet(lang.id)}
                      className={`rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                        lenguajeSnippet === lang.id
                          ? 'bg-white text-[#17261F] shadow-xs'
                          : 'text-[#53645B] hover:text-[#17261F]'
                      }`}
                    >
                      {lang.rotulo}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="download-grounded-client-file"
                  onClick={() =>
                    descargarArchivoCliente(
                      curlCliente.snippets?.[lenguajeSnippet] || curlCliente.curl_command,
                      lenguajeSnippet,
                      `${curlCliente.family_id}-${curlCliente.model}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download .{(LENGUAJES_CLIENTE.find((l) => l.id === lenguajeSnippet) || LENGUAJES_CLIENTE[0]).extension}
                </button>
                <button
                  type="button"
                  data-testid="download-prompt-catalog-json"
                  onClick={() => {
                    let parsedContext: unknown = curlCliente.catalog_context || null;
                    if (typeof curlCliente.catalog_context === 'string') {
                      try {
                        parsedContext = JSON.parse(curlCliente.catalog_context);
                      } catch {
                        parsedContext = curlCliente.catalog_context;
                      }
                    }
                    downloadTextFile(
                      `aux-ai-prompt-catalog-${curlCliente.mode}.json`,
                      JSON.stringify(
                        {
                          schema: 'aux-ai-grounded-request-v1',
                          mode: curlCliente.mode,
                          model: curlCliente.model,
                          provider: curlCliente.provider_label,
                          candidates_considered: curlCliente.candidates_considered,
                          catalog_total: curlCliente.catalog_total,
                          system_prompt: curlCliente.system_prompt || '',
                          catalog_context: parsedContext,
                        },
                        null,
                        2,
                      ),
                      'application/json;charset=utf-8',
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
                  title="Download the exact system prompt and grounded catalog candidates JSON sent to the model"
                >
                  <Download className="h-3.5 w-3.5 text-[#28523D]" aria-hidden="true" />
                  Prompt + Catalog
                </button>
                <button
                  type="button"
                  data-testid="copy-client-curl-button"
                  onClick={() => void copiarComandoCurl()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-1.5 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] whitespace-nowrap shrink-0"
                >
                  {copiadoCurl ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied {lenguajeSnippet.toUpperCase()}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy {lenguajeSnippet.toUpperCase()}
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre className="max-h-56 overflow-auto rounded-md border border-[#1E3B27] bg-[#0B1710] p-3 font-mono text-[11px] leading-relaxed text-[#D8F3DC]">
              {curlCliente.snippets?.[lenguajeSnippet] || curlCliente.curl_command}
            </pre>

            {(curlCliente.system_prompt || curlCliente.catalog_context) && (
              <details className="rounded-md border border-[#DCE4DE] bg-white px-3 py-2 text-xs">
                <summary className="cursor-pointer font-medium text-[#17261F]">
                  Inspect embedded System Prompt &amp; Grounded Catalog ({curlCliente.candidates_considered} candidates)
                </summary>
                <div className="mt-2.5 space-y-2">
                  {curlCliente.system_prompt && (
                    <div>
                      <p className="font-mono text-[11px] font-semibold text-[#28523D]">SYSTEM PROMPT</p>
                      <pre className="mt-1 max-h-32 overflow-auto rounded border border-[#E4EAE5] bg-[#F8FAF8] p-2 font-mono text-[11px] whitespace-pre-wrap text-[#17261F]">
                        {curlCliente.system_prompt}
                      </pre>
                    </div>
                  )}
                  {curlCliente.catalog_context && (
                    <div>
                      <p className="font-mono text-[11px] font-semibold text-[#28523D]">
                        CATALOG CONTEXT JSON ({curlCliente.candidates_considered} / {curlCliente.catalog_total} entries)
                      </p>
                      <pre className="mt-1 max-h-40 overflow-auto rounded border border-[#E4EAE5] bg-[#F8FAF8] p-2 font-mono text-[11px] text-[#17261F]">
                        {curlCliente.catalog_context}
                      </pre>
                    </div>
                  )}
                </div>
              </details>
            )}

            {catalogoModelos.service_policy.client_response_import_enabled && (
              <div className="space-y-2 border-t border-[#E4EAE5] pt-3">
                <label
                  htmlFor="client-curl-output-input"
                  className="block text-xs font-medium text-[#17261F]"
                >
                  Paste Client <code className="font-mono">curl</code> JSON Output to Validate Against AUX Catalog
                </label>
                <textarea
                  id="client-curl-output-input"
                  data-testid="client-curl-output-textarea"
                  rows={3}
                  value={salidaCurlCruda}
                  onChange={(e) => setSalidaCurlCruda(e.target.value)}
                  placeholder="Paste the raw JSON returned by curl (OpenAI, Gemini, Claude, Grok, Mistral, DeepSeek, or Qwen)..."
                  className="w-full rounded-md border border-[#C6D1C8] bg-white p-2.5 font-mono text-xs text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:outline-none"
                />
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={validandoSalidaCurl}
                    data-testid="import-curl-response-button"
                    onClick={() => void validarSalidaCurlCliente()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-60"
                  >
                    {validandoSalidaCurl ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Validate &amp; Render Matches
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Resultado estructurado del Motor AI */}
      {respuesta && (
        <section
          data-testid="ai-response-section"
          className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4EAE5] pb-3">
            <div className="space-y-0.5">
              <p className="font-mono text-[11px] font-semibold text-[#28523D]">
                {respuesta.mode === 'ipxe-cookmaster'
                  ? 'IPXE COOKMASTER AI'
                  : respuesta.mode === 'crawler-url'
                    ? 'CRAWLER URL AI'
                    : 'CATALOG ADVISOR'}{' '}
                · {respuesta.provider_label} ({respuesta.model}) · {respuesta.recommendations.length} VERIFIED MATCHES
              </p>
              <p className="text-xs text-[#53645B] tabular-nums">
                Evaluated {respuesta.candidates_considered} pre-ranked candidates out of {respuesta.catalog_total}{' '}
                catalog resources in {respuesta.elapsed_ms} ms
              </p>
            </div>

            {(respuesta.suggested_filters.category !== 'all' ||
              respuesta.suggested_filters.family !== 'all' ||
              respuesta.suggested_filters.search_query) && (
              <button
                type="button"
                data-testid="ai-apply-suggested-filter"
                onClick={() => onApplySuggestedFilter(respuesta.suggested_filters)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-1.5 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] whitespace-nowrap shrink-0"
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                Open Filtered Catalog
              </button>
            )}
          </div>

          <div className="rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-4 text-sm leading-relaxed text-[#17261F] whitespace-pre-line">
            {respuesta.answer}
          </div>

          {/* Receta cocinada por iPXE Cookmaster AI */}
          {respuesta.cooked_recipe && (
            <div
              data-testid="cooked-ipxe-recipe-card"
              className="rounded-lg border border-[#C6D1C8] bg-[#FAFBF9] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] font-semibold text-[#C26D42]">
                    IPXE COOKMASTER RECIPE · {respuesta.cooked_recipe.id}
                  </p>
                  <h3 className="mt-0.5 text-sm font-bold text-[#17261F]">
                    {respuesta.cooked_recipe.title}
                  </h3>
                  <p className="text-xs text-[#53645B]">
                    {respuesta.cooked_recipe.family} · {respuesta.cooked_recipe.release} ·{' '}
                    {respuesta.cooked_recipe.architecture} · {respuesta.cooked_recipe.boot_mode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={copiarRecetaCocinada}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
                  >
                    {copiadoIpxe ? (
                      <Check className="h-3.5 w-3.5 text-[#1F6A44]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiadoIpxe ? 'Copied #!ipxe' : 'Copy #!ipxe'}
                  </button>
                  <button
                    type="button"
                    onClick={guardarRecetaCocinada}
                    disabled={recetaGuardadaId === respuesta.cooked_recipe.id}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-60"
                  >
                    {recetaGuardadaId === respuesta.cooked_recipe.id ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {recetaGuardadaId === respuesta.cooked_recipe.id
                      ? 'Saved to components.ipxe'
                      : 'Add to Netboot Recipes'}
                  </button>
                </div>
              </div>

              <pre className="overflow-x-auto rounded-md border border-[#1E3B27] bg-[#0B1710] p-3.5 font-mono text-xs leading-relaxed text-[#D8F3DC]">
                {respuesta.cooked_recipe.commands}
              </pre>

              <p className="text-xs text-[#53645B]">{respuesta.cooked_recipe.notes}</p>
            </div>
          )}

          {respuesta.recommendations.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#53645B]">
                Recursos del catálogo {respuesta.catalog_version}
              </h3>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {respuesta.recommendations.map((rec) => (
                  <article
                    key={rec.entry_id}
                    className="flex flex-col justify-between gap-3 rounded-md border border-[#DCE2DC] bg-white p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-semibold text-[#17261F]">
                            {rec.entry_id}
                          </p>
                          <p className="text-xs text-[#53645B]">
                            {rec.family} · {rec.release} · {rec.architecture} · {rec.artifact_type}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-medium text-[#28523D] whitespace-nowrap shrink-0">
                          {rec.fit_role}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-[#2F3E36]">{rec.reason}</p>

                      <p className="font-mono text-[11px] text-[#53645B] tabular-nums">
                        {rec.size_bytes > 0 ? formatBytes(rec.size_bytes) : 'Size resolved on crawl'} ·{' '}
                        {rec.verified ? 'HTTP verified' : 'Pending live probe'} ·{' '}
                        {rec.sha256 ? 'SHA-256 recorded' : 'Checksum on C:2 crawl'}
                      </p>

                      <p className="text-[11px] text-[#53645B]">
                        <span className="font-semibold text-[#17261F]">Next step:</span> {rec.crawl_action}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1EE] pt-3">
                      <div className="flex items-center gap-3">
                        <a
                          href={rec.original_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#28523D] hover:underline"
                        >
                          Upstream URL
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenUrlInRepair(rec.original_url)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#53645B] hover:text-[#17261F]"
                        >
                          <Wrench className="h-3 w-3" aria-hidden="true" />
                          Probe URL
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onInspectAndCrawlEntry(rec.entry_id)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap"
                      >
                        <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect &amp; Crawl
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#53645B]">
              No exact catalog entries matched the strict filter constraints. Try broadening the category or architecture selector.
            </p>
          )}
        </section>
      )}

      {/* Diálogo modal para ajuste fino de la solicitud AI y del código cliente */}
      {dialogoAjusteAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fine-tune-dialog-title"
          data-testid="fine-tune-request-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1B14]/55 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDialogoAjusteAbierto(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDialogoAjusteAbierto(false);
          }}
        >
          <div className="w-full max-w-xl rounded-lg border border-[#C6D1C8] bg-white shadow-xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-[#E4EAE5] bg-[#FAFBF9] px-5 py-4">
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#28523D]">
                  ASK-JEEVES AI · FINE-TUNE REQUEST PARAMETERS
                </p>
                <h3 id="fine-tune-dialog-title" className="mt-0.5 text-base font-bold text-[#17261F]">
                  Fine-Tune AI Request &amp; Client Code
                </h3>
                <p className="mt-0.5 text-xs text-[#53645B]">
                  Adjust sampling, token budgets, custom directives, and client language (defaults from{' '}
                  <code className="font-mono text-[#17261F]">aux.config.json</code>).
                </p>
              </div>
              <button
                type="button"
                aria-label="Close fine-tune dialog"
                onClick={() => setDialogoAjusteAbierto(false)}
                className="rounded p-1 text-[#53645B] hover:bg-[#EEF2EE] hover:text-[#17261F]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="flex items-center justify-between font-medium text-[#17261F]">
                    <span>Temperature</span>
                    <span className="font-mono text-[#28523D] tabular-nums">{temperatura.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    data-testid="fine-tune-temperature-slider"
                    min={catalogoModelos.min_temperature ?? AUX_CONFIG.model_catalog.min_temperature}
                    max={catalogoModelos.max_temperature ?? AUX_CONFIG.model_catalog.max_temperature}
                    step={0.05}
                    value={temperatura}
                    onChange={(e) => setTemperatura(Number(e.target.value))}
                    className="w-full accent-[#28523D]"
                  />
                  <span className="block text-[11px] text-[#53645B]">
                    Lower (0.0–0.3) = deterministic URL &amp; iPXE output; higher = broader comparison.
                  </span>
                </label>

                <label className="block space-y-1.5">
                  <span className="flex items-center justify-between font-medium text-[#17261F]">
                    <span>Top-P (Nucleus)</span>
                    <span className="font-mono text-[#28523D] tabular-nums">{topP.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    data-testid="fine-tune-top-p-slider"
                    min={catalogoModelos.min_top_p ?? AUX_CONFIG.model_catalog.min_top_p}
                    max={catalogoModelos.max_top_p ?? AUX_CONFIG.model_catalog.max_top_p}
                    step={0.05}
                    value={topP}
                    onChange={(e) => setTopP(Number(e.target.value))}
                    className="w-full accent-[#28523D]"
                  />
                  <span className="block text-[11px] text-[#53645B]">
                    Controls token probability cutoff ({catalogoModelos.min_top_p ?? 0.05}–{catalogoModelos.max_top_p ?? 1.0}).
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block font-medium text-[#17261F]">
                  {profilusActivo === 'local' ? 'Salida local (128–2048 tokens)' : 'Salida máxima (tokens)'}
                  <input
                    type="number"
                    min={catalogoModelos.min_output_tokens}
                    max={profilusActivo === 'local' ? 2048 : catalogoModelos.max_output_tokens_cap}
                    value={profilusActivo === 'local' ? Math.min(2048, maxSalidaTokens) : maxSalidaTokens}
                    onChange={(e) =>
                      setMaxSalidaTokens(Number(e.target.value) || catalogoModelos.default_max_output_tokens)
                    }
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                  />
                </label>

                <label className="block font-medium text-[#17261F]">
                  Context Window (tokens)
                  <input
                    type="number"
                    min={catalogoModelos.min_context_tokens}
                    max={catalogoModelos.max_context_tokens_cap}
                    readOnly={profilusActivo === 'local'}
                    value={profilusActivo === 'local' ? catalogoModelos.context_window_tokens : ventanaTokens}
                    onChange={(e) =>
                      setVentanaTokens(Number(e.target.value) || catalogoModelos.context_window_tokens)
                    }
                    className="mt-1 w-full rounded border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 font-mono text-xs text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="flex items-center justify-between font-medium text-[#17261F]">
                  <span>Custom Request Directives (Appended to System Prompt)</span>
                  <span className="font-mono text-[11px] text-[#53645B] tabular-nums">
                    {directivaExtra.length}/{catalogoModelos.max_custom_instruction_chars ?? 600}
                  </span>
                </span>
                <textarea
                  rows={3}
                  data-testid="fine-tune-custom-instruction"
                  maxLength={catalogoModelos.max_custom_instruction_chars ?? 600}
                  value={directivaExtra}
                  onChange={(e) => setDirectivaExtra(e.target.value)}
                  placeholder="e.g. Reply in Spanish, prefer light (<500 MiB) netboot images, include SHA-256 verification notes..."
                  className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] p-2.5 text-xs text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="space-y-1.5">
                <span className="block font-medium text-[#17261F]">Default Client Code Format</span>
                <div className="inline-flex rounded-md bg-[#EEF2EE] p-1">
                  {LENGUAJES_CLIENTE.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setLenguajeSnippet(lang.id)}
                      className={`rounded px-3 py-1 font-mono text-xs font-medium transition-colors ${
                        lenguajeSnippet === lang.id
                          ? 'bg-white text-[#17261F] shadow-xs'
                          : 'text-[#53645B] hover:text-[#17261F]'
                      }`}
                    >
                      {lang.rotulo}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4EAE5] bg-[#FAFBF9] px-5 py-3.5">
              <button
                type="button"
                data-testid="fine-tune-reset-button"
                onClick={() => {
                  setTemperatura(
                    catalogoModelos.default_temperature ?? AUX_CONFIG.model_catalog.default_temperature,
                  );
                  setTopP(catalogoModelos.default_top_p ?? AUX_CONFIG.model_catalog.default_top_p);
                  setMaxSalidaTokens(catalogoModelos.default_max_output_tokens);
                  setVentanaTokens(catalogoModelos.context_window_tokens);
                  setDirectivaExtra('');
                  setLenguajeSnippet('php');
                  if (typeof window !== 'undefined') {
                    try {
                      window.localStorage.removeItem(CLAVE_PREFERENCIAS_IA);
                    } catch {
                      // Ignora almacenamiento restringido
                    }
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#53645B] hover:border-[#28523D] hover:text-[#17261F]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Defaults
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={construyendoCurl || requiereOptIn}
                  data-testid="fine-tune-apply-build-button"
                  onClick={() => {
                    setDialogoAjusteAbierto(false);
                    void construirCurlCliente();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-1.5 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] disabled:opacity-50"
                >
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                  Apply &amp; Build {lenguajeSnippet.toUpperCase()}
                </button>
                <button
                  type="button"
                  data-testid="fine-tune-apply-button"
                  onClick={() => setDialogoAjusteAbierto(false)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Apply Settings
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
