/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · VISTA DE CATÁLOGO Y MATRIZ PASCDE DE 24 BITS
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Renderiza la tabla de alta densidad de todos los recursos del catálogo AUX
 *   (367 entradas en 8.0.1-beta.9, incluyendo distribuciones Linux, Windows y
 *   macOS), ofrece filtros por búsqueda, familia y estado de auditoría, integra
 *   el inspector PASCDE de 24 bits y gestiona la importación/exportación de
 *   instantáneas `aux-status-v1` y `catalog.json`.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - genus / genera   (lat. familia/linaje)  : familias del catálogo
 *   - limes            (lat. límite)          : límite visible de paginación
 *   - criba            (cast. filtro)         : estado de filtrado de auditoría
 *   - consulta         (cast. búsqueda)       : texto de búsqueda libre
 *   - codex            (lat. registro)        : entrada activa seleccionada
 *   - verbum24         (lat. palabra 24 bits) : representación hex PASCDE
 *   - nuntius          (lat. aviso)           : retroalimentación de importación
 * ============================================================================
 */

import { useMemo, useRef, useState } from 'react';
import { Download, Search, Upload } from 'lucide-react';
import type { BootEvidence, CatalogEntry, PolicyPreset } from '../types/aux';
import { encodeWord24, formatBytes, type StatusSnapshotInput } from '../lib/policy24';
import { RascdeInspector } from './RascdeInspector';

/** Propiedades de la vista de catálogo (contrato público estable). */
interface CatalogueViewProps {
  entries: CatalogEntry[];
  presets: PolicyPreset[];
  selectedId: string;
  modifiedIds: Set<string>;
  onSelectId: (id: string) => void;
  onUpdatePolicy: (resourceId: string, nextPolicy: string) => void;
  onUpdatePriority: (resourceId: string, nextPriority: string) => void;
  onResetPolicy: (resourceId: string) => void;
  onRecordBootEvidence: (resourceId: string, evidence: BootEvidence) => void;
  onExportCatalog: () => void;
  onExportStatus: () => void;
  onImportStatus: (snapshot: StatusSnapshotInput) => { ok: boolean; message: string };
}

/** Tamaño máximo permitido al importar una instantánea JSON de `checkstatus` (2 MiB). */
const LIMES_IMPORTACION_BYTES = 2 * 1024 * 1024;

/** Cantidad inicial de filas renderizadas en la tabla antes de pulsar "Load more". */
const LIMES_INICIAL_FILAS = 30;

/**
 * Vista maestra del catálogo AUX con inspector PASCDE superior y tabla filtrable.
 */
export function CatalogueView({
  entries,
  presets,
  selectedId,
  modifiedIds,
  onSelectId,
  onUpdatePolicy,
  onUpdatePriority,
  onResetPolicy,
  onRecordBootEvidence,
  onExportCatalog,
  onExportStatus,
  onImportStatus,
}: CatalogueViewProps) {
  const [consultaTexto, setConsultaTexto] = useState('');
  const [filtroGenus, setFiltroGenus] = useState('all');
  const [cribaAuditoria, setCribaAuditoria] = useState<'all' | 'verified' | 'needs-review' | 'attested'>('all');
  const [limesFilas, setLimesFilas] = useState(LIMES_INICIAL_FILAS);
  const [nuntiusImportacion, setNuntiusImportacion] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const referenciaArchivo = useRef<HTMLInputElement>(null);

  /** Lista ordenada de familias presentes en el catálogo con su recuento. */
  const generaDisponibles = useMemo(() => {
    const mapaConteo = new Map<string, number>();
    for (const codex of entries) {
      mapaConteo.set(codex.family, (mapaConteo.get(codex.family) || 0) + 1);
    }
    return Array.from(mapaConteo.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([nombre, cantidad]) => ({ nombre, cantidad }));
  }, [entries]);

  /** Entradas filtradas según familia, estado de auditoría y texto libre (incluye PASCDE). */
  const entradasFiltradas = useMemo(() => {
    const aguja = consultaTexto.trim().toLowerCase();
    return entries.filter((codex) => {
      if (filtroGenus !== 'all' && codex.family !== filtroGenus) return false;
      if (cribaAuditoria === 'verified' && !codex.audit.verified) return false;
      if (cribaAuditoria === 'needs-review' && codex.audit.verified) return false;
      if (cribaAuditoria === 'attested' && codex.audit.boot_test !== 'login-reached') return false;
      if (!aguja) return true;
      const verbum24 = encodeWord24(codex.policy, codex.availability, codex.state, codex.priority || '0');
      return `${codex.id} ${codex.name} ${codex.family} ${codex.release} ${codex.architecture} ${codex.original_url} ${codex.policy} ${verbum24}`
        .toLowerCase()
        .includes(aguja);
    });
  }, [entries, consultaTexto, filtroGenus, cribaAuditoria]);

  const codexActivo = useMemo(
    () => entries.find((codex) => codex.id === selectedId) || entradasFiltradas[0] || entries[0],
    [entries, selectedId, entradasFiltradas],
  );

  /** Lee y valida una instantánea `aux-status-v1` seleccionada desde disco local. */
  const manejarArchivoEstado = async (evento: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!archivo) return;
    if (archivo.size > LIMES_IMPORTACION_BYTES) {
      setNuntiusImportacion({ tipo: 'error', texto: 'Choose a checkstatus JSON snapshot up to 2 MiB.' });
      return;
    }
    try {
      const instantanea = JSON.parse(await archivo.text()) as StatusSnapshotInput;
      const resultado = onImportStatus(instantanea);
      setNuntiusImportacion({ tipo: resultado.ok ? 'ok' : 'error', texto: resultado.message });
    } catch (error) {
      setNuntiusImportacion({
        tipo: 'error',
        texto: error instanceof Error ? error.message : 'Unable to parse JSON snapshot.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D7DFD8] pb-5">
        <div>
          <p className="text-xs font-medium text-[#53645B]">aux-catalog · aux-checkstatus · PASCDE 24-bit board</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17261F]">Catalog & 24-Bit PASCDE Matrix</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#53645B]">
            Filter all {entries.length} resources, edit Priority (P) and CDE policies, and record verified boot-to-login
            evidence. Exported <code className="font-mono text-xs text-[#17261F]">catalog.json</code> preserves manual
            decisions separately from observed A/S status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportStatus}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export status.json
          </button>
          <button
            type="button"
            onClick={() => referenciaArchivo.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import checkstatus
          </button>
          <input
            ref={referenciaArchivo}
            type="file"
            accept=".json,application/json"
            onChange={manejarArchivoEstado}
            className="sr-only"
            aria-label="Import aux checkstatus JSON snapshot"
          />
          <button
            type="button"
            onClick={onExportCatalog}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download catalog.json
          </button>
        </div>
      </div>

      {nuntiusImportacion && (
        <div
          role="status"
          className={`rounded-md border px-4 py-2.5 text-xs font-medium ${
            nuntiusImportacion.tipo === 'ok'
              ? 'border-[#C6DFCD] bg-[#F3FAF5] text-[#1D4D33]'
              : 'border-[#E5BCB5] bg-[#FFF5F3] text-[#8C2D1F]'
          }`}
        >
          {nuntiusImportacion.texto}
        </div>
      )}

      {/* Inspector activo de la matriz PASCDE de 24 bits */}
      {codexActivo && (
        <RascdeInspector
          entry={codexActivo}
          presets={presets}
          onUpdatePolicy={onUpdatePolicy}
          onUpdatePriority={onUpdatePriority}
          onResetPolicy={onResetPolicy}
          onRecordBootEvidence={onRecordBootEvidence}
          isModified={modifiedIds.has(codexActivo.id)}
        />
      )}

      {/* Barra de filtros y tabla de recursos */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#D7DFD8] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="catalog-search" className="sr-only">
              Search catalog resources
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7C72]"
                aria-hidden="true"
              />
              <input
                id="catalog-search"
                type="search"
                value={consultaTexto}
                onChange={(evento) => {
                  setConsultaTexto(evento.target.value);
                  setLimesFilas(LIMES_INICIAL_FILAS);
                }}
                placeholder="Filter by ID, distribution, release, architecture, URL, or PASCDE hex..."
                className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] py-2 pl-9 pr-3 text-sm text-[#17261F] placeholder:text-[#73847A] focus:border-[#28523D] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="family-filter" className="sr-only">
              Filter by family
            </label>
            <select
              id="family-filter"
              value={filtroGenus}
              onChange={(evento) => {
                setFiltroGenus(evento.target.value);
                setLimesFilas(LIMES_INICIAL_FILAS);
              }}
              className="w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
            >
              <option value="all">All families ({entries.length})</option>
              {generaDisponibles.map((genus) => (
                <option key={genus.nombre} value={genus.nombre}>
                  {genus.nombre} ({genus.cantidad})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-[#EEF2EE] p-1 md:col-span-4" role="group" aria-label="Audit status filter">
            {(
              [
                ['all', 'All'],
                ['verified', 'Verified'],
                ['needs-review', 'Pending'],
                ['attested', 'Login S:8'],
              ] as const
            ).map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                onClick={() => {
                  setCribaAuditoria(valor);
                  setLimesFilas(LIMES_INICIAL_FILAS);
                }}
                className={`flex-1 rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  cribaAuditoria === valor
                    ? 'bg-white text-[#17261F] shadow-xs'
                    : 'text-[#53645B] hover:text-[#17261F]'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#53645B] tabular-nums">
          <span>
            Showing {Math.min(limesFilas, entradasFiltradas.length)} of {entradasFiltradas.length} matching resources
          </span>
          <span>Click any row to inspect or edit its 24-bit PASCDE matrix above</span>
        </div>

        {/* Tabla de datos de alta densidad */}
        {entradasFiltradas.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#C6D1C8] py-10 text-center">
            <p className="text-sm font-medium text-[#17261F]">No catalog entries match the active filters.</p>
            <p className="mt-1 text-xs text-[#53645B]">Clear the search query or switch family/audit filters.</p>
            <button
              type="button"
              onClick={() => {
                setConsultaTexto('');
                setFiltroGenus('all');
                setCribaAuditoria('all');
              }}
              className="mt-3 rounded-md border border-[#28523D] px-3 py-1.5 text-xs font-medium text-[#28523D] hover:bg-[#28523D] hover:text-white"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#D7DFD8] text-[11px] font-semibold tracking-wider text-[#53645B] uppercase">
                  <th className="py-2.5 pr-4">Resource</th>
                  <th className="py-2.5 px-3">Release / Arch</th>
                  <th className="py-2.5 px-3">HTTP Audit</th>
                  <th className="py-2.5 px-3 text-right">Size</th>
                  <th className="py-2.5 pl-3 text-right">PASCDE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEFEA]">
                {entradasFiltradas.slice(0, limesFilas).map((codex) => {
                  const estaSeleccionada = codexActivo?.id === codex.id;
                  const verbum24 = encodeWord24(
                    codex.policy,
                    codex.availability,
                    codex.state,
                    codex.priority || '0',
                  );
                  return (
                    <tr
                      key={codex.id}
                      onClick={() => onSelectId(codex.id)}
                      className={`cursor-pointer transition-colors ${
                        estaSeleccionada ? 'bg-[#ECF3EE]' : 'hover:bg-[#F7F9F7]'
                      }`}
                    >
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={(evento) => {
                            evento.stopPropagation();
                            onSelectId(codex.id);
                          }}
                          className="text-left font-medium text-[#17261F] hover:text-[#28523D] focus-visible:underline"
                        >
                          {codex.name}
                          {modifiedIds.has(codex.id) && (
                            <span className="ml-2 font-mono text-[11px] font-semibold text-[#C26D42]">
                              (edited)
                            </span>
                          )}
                        </button>
                        <p className="max-w-md truncate font-mono text-[11px] text-[#607268]">{codex.id}</p>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#394A41] whitespace-nowrap">
                        {codex.release} · <span className="font-mono">{codex.architecture}</span>
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            codex.audit.verified
                              ? 'font-medium text-[#1F6A44]'
                              : codex.audit.status === 'not-checked'
                                ? 'text-[#607268]'
                                : 'font-medium text-[#B45309]'
                          }
                        >
                          {codex.audit.verified
                            ? `Verified · ${codex.audit.http_status ?? 200}`
                            : codex.audit.status === 'not-checked'
                              ? 'Reference only'
                              : codex.audit.status}
                        </span>
                        {codex.audit.boot_test === 'login-reached' && (
                          <span className="ml-2 font-mono text-[11px] font-semibold text-[#28523D]">· S:8 Login</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-[#53645B] tabular-nums whitespace-nowrap">
                        {formatBytes(codex.size_bytes)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                        <span className="text-[#3B4A82]">{verbum24.slice(0, 1)}</span>
                        <span className="text-[#0E7490]">{verbum24.slice(1, 3)}</span>
                        <span className="text-[#C26D42]">{verbum24.slice(3)}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {entradasFiltradas.length > limesFilas && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setLimesFilas((previo) => previo + 40)}
              className="rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-4 py-2 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
            >
              Load more resources ({entradasFiltradas.length - limesFilas} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
