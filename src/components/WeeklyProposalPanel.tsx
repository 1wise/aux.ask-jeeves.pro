/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 · PANEL DE PROPUESTA SEMANAL DE AVATAR (`aux-catalog-v8`)
 * ============================================================================
 * Timestamp: 2026-12-18
 * Version: 2.0.0
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Muestra el resumen estructurado de la propuesta semanal activa de Avatar
 *   (actualizaciones de versión, nuevas entradas verificadas, imágenes mínimas
 *   iPXE de AUX y recursos preservados sin pérdida) y permite importar,
 *   previsualizar y fusionar nuevas propuestas semanales `aux-catalog-v8`
 *   conservando siempre las decisiones manuales PASCDE (P y CDE).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - propositum   (lat. propuesta)     : propuesta semanal `aux-catalog-v8`
 *   - synkrisis    (gr. σύγκρισις)      : vista previa de diferencias antes de aplicar
 *   - codex        (lat. entrada)       : recurso del catálogo AUX
 *   - nuntius      (lat. aviso)         : mensaje de resultado o error de carga
 * ============================================================================
 */

import { revisarMenu } from '../lib/menuCheck';
import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Download,
  FileJson,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  AuxRecipe,
  CatalogEntry,
  WeeklyProposalMergeResult,
  WeeklyProposalSummary,
} from '../types/aux';
import { formatBytes } from '../lib/policy24';
import {
  fusionarPropuestaSemanal,
  LIMES_BYTES_PROPUESTA,
} from '../lib/proposal';

/** Propiedades recibidas por el panel de propuesta semanal. */
interface WeeklyProposalPanelProps {
  entries: CatalogEntry[];
  recipes: AuxRecipe[];
  activeProposal?: WeeklyProposalSummary;
  onApplyProposal: (result: WeeklyProposalMergeResult) => void;
  onExportCatalog: () => void;
  onInspectEntry: (entryId: string) => void;
}

/**
 * Vista dedicada a revisar la propuesta semanal de Avatar integrada en el
 * catálogo y a importar nuevas propuestas semanales `aux-catalog-v8`.
 */
export function WeeklyProposalPanel({
  entries,
  recipes,
  activeProposal,
  onApplyProposal,
  onExportCatalog,
  onInspectEntry,
}: WeeklyProposalPanelProps) {
  const [menu, setMenu] = useState<ReturnType<typeof revisarMenu> | null>(null);
  const [falloMenu, setFalloMenu] = useState('');
  const referenciaArchivoRef = useRef<HTMLInputElement>(null);
  const [synkrisisPrevia, setSynkrisisPrevia] = useState<WeeklyProposalMergeResult | null>(null);
  const [nombreArchivoCargado, setNombreArchivoCargado] = useState<string | null>(null);
  const [nuntius, setNuntius] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  /** Imágenes oficiales mínimas iPXE de la familia `aux`. */
  const imagenesMinimasAux = useMemo(
    () => entries.filter((codex) => codex.family === 'aux'),
    [entries],
  );

  /** Lee y valida en seco cualquier propuesta JSON `aux-catalog-v8` seleccionada por el operador. */
  const manejarSeleccionArchivo = async (evento: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!archivo) return;

    setNuntius(null);
    setSynkrisisPrevia(null);
    setNombreArchivoCargado(null);
    if (archivo.size > LIMES_BYTES_PROPUESTA) {
      setNuntius({
        tipo: 'error',
        texto: `Proposal file exceeds the ${Math.round(LIMES_BYTES_PROPUESTA / (1024 * 1024))} MiB safety cap.`,
      });
      return;
    }

    try {
      const texto = await archivo.text();
      const documento = JSON.parse(texto) as unknown;
      const resultado = fusionarPropuestaSemanal(entries, recipes, documento);
      setSynkrisisPrevia(resultado);
      setNombreArchivoCargado(archivo.name);
      setNuntius({
        tipo: 'ok',
        texto: `Validated "${archivo.name}" (${resultado.summary.version}): ${resultado.updated.length} updated, ${resultado.added.length} new, ${resultado.deduped_ids.length} duplicate URL(s) deduplicated.`,
      });
    } catch (error) {
      setSynkrisisPrevia(null);
      setNombreArchivoCargado(null);
      setNuntius({
        tipo: 'error',
        texto: error instanceof Error ? error.message : 'Unable to parse aux-catalog-v8 proposal JSON.',
      });
    }
  };

  /** Aplica al catálogo vivo la propuesta previamente validada y limpia la vista previa. */
  const manejarAplicarPrevia = () => {
    if (!synkrisisPrevia) return;
    if (synkrisisPrevia.summary.source_version && !synkrisisPrevia.updated.length && !synkrisisPrevia.added.length) {
      setNuntius({tipo:'ok',texto:'El catálogo ya contiene las observaciones de esta selección.'});
      setSynkrisisPrevia(null);
      return;
    }
    onApplyProposal(synkrisisPrevia);
    setNuntius({
      tipo: 'ok',
      texto: `Applied ${synkrisisPrevia.summary.version}: ${synkrisisPrevia.updated.length} record(s) updated, ${synkrisisPrevia.added.length} new entry(ies) merged. All existing entries and manual PASCDE bits preserved.`,
    });
    setSynkrisisPrevia(null);
    setNombreArchivoCargado(null);
  };

  const propuestaActiva = synkrisisPrevia ? synkrisisPrevia.summary : activeProposal;

  return (
    <div className="space-y-5">
      {/* Cabecera de la propuesta semanal de Avatar + acciones de importación y exportación */}
      <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8EDE9] pb-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium text-[#28523D]">
              <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Propuesta de catálogo de Avatar · {propuestaActiva?.timestamp || 'Sin fecha'} ·{' '}
                <span className="font-mono">{propuestaActiva?.version || 'Sin versión de catálogo'}</span>
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold text-[#17261F]">
              Actualizar el catálogo con una propuesta de Avatar
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              {propuestaActiva?.note ||
                'Merges Avatar weekly aux-catalog-v8 updates without dropping un-listed catalog resources or overwriting manual PASCDE priority/policy bits.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => referenciaArchivoRef.current?.click()}
              data-testid="upload-weekly-proposal"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#28523D] bg-white px-3 py-2 text-xs font-medium text-[#28523D] hover:bg-[#ECF3EE] whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Importar propuesta JSON
            </button>
            <input
              ref={referenciaArchivoRef}
              type="file"
              accept=".json,application/json"
              onChange={manejarSeleccionArchivo}
              className="sr-only"
              aria-label="Import Avatar weekly proposal JSON"
            />
            <button
              type="button"
              onClick={onExportCatalog}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Exportar catálogo
            </button>
          </div>
        </div>

        {/* Franja de 4 métricas de sincronización */}
        {propuestaActiva && (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-medium text-[#53645B]">Registros actualizados</p>
              <p
                className="mt-0.5 font-mono text-xl font-semibold text-[#1F6A44] tabular-nums"
                data-testid="proposal-updated-count"
              >
                {propuestaActiva.updated_count}
              </p>
              <p className="text-[11px] text-[#607268]">Datos, enlaces y observaciones</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#53645B]">Altas</p>
              <p
                className="mt-0.5 font-mono text-xl font-semibold text-[#3B4A82] tabular-nums"
                data-testid="proposal-added-count"
              >
                +{propuestaActiva.added_count}
              </p>
              <p className="text-[11px] text-[#607268]">De {propuestaActiva.proposal_entries_count} filas recibidas</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#53645B]">Sin modificar</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#17261F] tabular-nums">
                {propuestaActiva.preserved_existing_count}
              </p>
              <p className="text-[11px] text-[#607268]">Se mantienen en el catálogo</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#53645B]">Duplicados y rechazos</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#C26D42] tabular-nums">
                {propuestaActiva.deduped_count} / {propuestaActiva.skipped_count}
              </p>
              <p className="text-[11px] text-[#607268]">Repetidos / descartados</p>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-[#D7DFD8] bg-white p-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-2xl">
            <h3 className="font-semibold text-[#17261F]">Comprobar destinos del menú iPXE</h3>
            <p className="mt-1 text-xs text-[#53645B]">Busca etiquetas locales para cada opción y detecta identificadores repetidos en un mismo submenú. El archivo se analiza en el navegador sin ejecutarlo.</p>
          </div>
          <label className="cursor-pointer rounded-md border border-[#B3C5B7] px-3 py-2 text-xs font-semibold text-[#28523D] hover:bg-[#EDF5EE] focus-within:ring-2">
            Revisar archivo .ipxe
            <input className="sr-only" type="file" accept=".ipxe,.txt,text/plain" onChange={async ev=>{
              const f=ev.currentTarget.files?.[0];
              ev.currentTarget.value='';
              if (!f) return;
              setMenu(null);
              setFalloMenu('');
              try {
                if (f.size > 2*1024*1024) throw Error();
                const res=revisarMenu(await f.text());
                if (!res.opciones) throw Error();
                setMenu(res);
              } catch {setFalloMenu('Se necesita un menú iPXE con opciones de hasta 2 MiB.');}
            }}/>
          </label>
        </div>
        {falloMenu && <p role="alert" className="mt-3 text-xs text-red-800">{falloMenu}</p>}
        {menu && <div role="status" className="mt-3 space-y-2 text-xs">
          <p>{menu.opciones} opciones · {menu.sinDestino} sin etiqueta de destino · {menu.repetidas} repeticiones dentro del mismo submenú</p>
          {menu.destinos.length>0 && <details>
            <summary className="cursor-pointer font-medium text-[#963C24]">Ver {menu.destinos.length} etiquetas ausentes</summary>
            <p className="mt-1 break-all font-mono">{menu.destinos.join(' · ')}</p>
          </details>}
        </div>}
      </section>

      {nuntius && (
        <div
          role="status"
          className={`rounded-md border px-4 py-3 text-xs font-medium ${
            nuntius.tipo === 'ok'
              ? 'border-[#C6DFCD] bg-[#F3FAF5] text-[#1D4D33]'
              : 'border-[#E5BCB5] bg-[#FFF5F3] text-[#8C2D1F]'
          }`}
        >
          {nuntius.texto}
        </div>
      )}

      {/* Panel de confirmación previa cuando el usuario sube un nuevo archivo `aux-catalog-v8` */}
      {synkrisisPrevia && (
        <section
          className="rounded-lg border border-[#28523D] bg-[#F7FBF8] p-5 space-y-4"
          data-testid="proposal-preview-banner"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4D33]">
                <FileJson className="h-4 w-4" aria-hidden="true" />
                Vista previa · {nombreArchivoCargado}
              </p>
              <p className="mt-1 text-xs text-[#394A41]">
                Ready to merge <strong className="font-semibold">{synkrisisPrevia.updated.length}</strong> updated
                entries and <strong className="font-semibold">{synkrisisPrevia.added.length}</strong> new
                entries into the live catalog ({synkrisisPrevia.merged_entries.length} total resources across{' '}
                {synkrisisPrevia.total_families} families).
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSynkrisisPrevia(null);
                  setNombreArchivoCargado(null);
                }}
                className="rounded-md border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#53645B] hover:text-[#17261F]"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={manejarAplicarPrevia}
                data-testid="apply-weekly-proposal"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Aplicar al catálogo de trabajo
              </button>
            </div>
          </div>

          {synkrisisPrevia.skipped.length > 0 && (
            <div className="rounded-md border border-[#E5BCB5] bg-[#FFF5F3] p-3 text-xs text-[#8C2D1F]">
              <p className="font-semibold">
                {synkrisisPrevia.skipped.length} entry(ies) skipped by URL/schema validation:
              </p>
              <ul className="mt-1 list-disc pl-5 space-y-0.5 font-mono text-[11px]">
                {synkrisisPrevia.skipped.slice(0, 6).map((item) => (
                  <li key={`${item.id}-${item.reason}`}>
                    {item.id}: {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Bloque destacado: 4 imágenes mínimas iPXE de AUX */}
      {imagenesMinimasAux.length > 0 && (
        <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8EDE9] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#17261F]">
                AUX Minimal iPXE Boot Images ({imagenesMinimasAux.length})
              </h3>
              <p className="mt-0.5 text-xs text-[#53645B]">
                Imágenes del catálogo importado con sumas SHA-256 publicadas y política{' '}
                <span className="font-mono text-[#17261F]">004</span>.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6A44]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              SHA-256 publicado
            </span>
          </div>

          <div className="mt-3 divide-y divide-[#EDF1EE]">
            {imagenesMinimasAux.map((img) => (
              <div key={img.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#17261F]">{img.name}</p>
                  <p className="font-mono text-[11px] text-[#53645B]">
                    {img.id} · {img.architecture} · {img.release} · {formatBytes(img.size_bytes)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="hidden font-mono text-[11px] text-[#607268] sm:inline">
                    {img.sha256 ? `${img.sha256.slice(0, 14)}…${img.sha256.slice(-6)}` : '—'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectEntry(img.id)}
                    className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1 text-[11px] font-medium text-[#28523D] hover:border-[#28523D]"
                  >
                    Inspect in Crawler
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tabla de actualizaciones de versión y huellas SHA-256 integradas desde la propuesta */}
      {propuestaActiva && propuestaActiva.highlights.length > 0 && (
        <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
          <div className="border-b border-[#E8EDE9] pb-3">
            <h3 className="text-sm font-semibold text-[#17261F]">
              Cambios de tamaño o suma ({propuestaActiva.highlights.length})
            </h3>
            <p className="mt-0.5 text-xs text-[#53645B]">
              Existing resources refreshed with newer upstream releases, sizes, SHA-256 digests, or netboot recipes
              while keeping manual PASCDE bits intact.
            </p>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#D7DFD8] text-[11px] font-semibold tracking-wider text-[#53645B] uppercase">
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2 px-2">Release Transition</th>
                  <th className="py-2 px-2 text-right">Size</th>
                  <th className="py-2 px-2">SHA-256</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1EE]">
                {propuestaActiva.highlights.map((cambio) => (
                  <tr key={cambio.id} className="hover:bg-[#F7F9F7]">
                    <td className="py-2.5 pr-3">
                      <p className="font-mono font-semibold text-[#17261F]">{cambio.id}</p>
                      <p className="text-[11px] text-[#53645B]">
                        {cambio.family}
                        {cambio.recipe_updated ? ' · netboot recipe updated' : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 font-mono whitespace-nowrap">
                      {cambio.previous_release !== cambio.next_release ? (
                        <>
                          <span className="text-[#607268]">{cambio.previous_release}</span>
                          <span className="mx-1.5 text-[#A3B1A8]">→</span>
                          <span className="font-semibold text-[#1F6A44]">{cambio.next_release}</span>
                        </>
                      ) : (
                        <span className="text-[#17261F]">
                          {cambio.next_release}
                          {cambio.url_changed ? ' (URL refreshed)' : cambio.recipe_updated ? ' (recipe)' : ' (HTTP)'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-[#53645B] tabular-nums whitespace-nowrap">
                      {formatBytes(cambio.size_bytes)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-[#53645B] whitespace-nowrap">
                      {cambio.sha256 ? `${cambio.sha256.slice(0, 12)}…${cambio.sha256.slice(-6)}` : '—'}
                    </td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectEntry(cambio.id)}
                        className="font-medium text-[#28523D] hover:underline"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
