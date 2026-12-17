/**
 * ============================================================================
 * AUX 8.1-beta.1 · PANEL TABULARIUM (REGISTRO DE CRAWLS Y MENÚS iPXE)
 * ============================================================================
 * Timestamp        : 2026-12-17
 * Version          : 8.1-beta.1
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Muestra el registro compartido de rastreos (crawls) y menús `#!ipxe`
 *   ejecutados mediante el servicio AUX / modelos embebidos de 1wise, con
 *   exportación JSON y aviso claro de privacidad cero-registro para las
 *   solicitudes pagadas por el cliente (Origin API / Insert Coin).
 * ============================================================================
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { EstadoTabularium } from '../lib/registry';
import { copyToClipboard, downloadTextFile } from '../utils/download';

export function RegistryPanel() {
  const [registro, setRegistro] = useState<EstadoTabularium | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  const cargarRegistro = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch('/api/registry?limit=200');
      const texto = await res.text();
      if (!res.ok) {
        let mensajeError = `Unable to load registry (HTTP ${res.status}).`;
        try {
          const parsedErr = JSON.parse(texto) as { error?: string };
          if (parsedErr.error) mensajeError = parsedErr.error;
        } catch {
          mensajeError = `Registry API (/api/registry) returned HTTP ${res.status}. Ensure the AUX Node server (node server.ts) is running.`;
        }
        throw new Error(mensajeError);
      }
      let datos: EstadoTabularium;
      try {
        datos = JSON.parse(texto) as EstadoTabularium;
      } catch {
        throw new Error('Registry API (/api/registry) returned non-JSON data. Ensure the AUX Node server is running.');
      }
      setRegistro(datos);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch AUX registry.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarRegistro();
  }, [cargarRegistro]);

  const exportarRegistroJson = () => {
    if (!registro) return;
    downloadTextFile(
      'aux-crawl-menu-registry.json',
      JSON.stringify(registro, null, 2),
      'application/json',
    );
  };

  const copiarComandos = async (id: string, comandos: string) => {
    const ok = await copyToClipboard(comandos);
    if (ok) {
      setCopiadoId(id);
      setTimeout(() => setCopiadoId(null), 1800);
    }
  };

  return (
    <section
      data-testid="aux-registry-panel"
      aria-label="Shared crawl and iPXE menu registry"
      className="space-y-5"
    >
      {/* Cabecera + cláusula de privacidad para tráfico pagado por el cliente */}
      <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-semibold text-[#28523D]">
              AUX SHARED REGISTRY · CRAWLS &amp; iPXE MENUS
            </p>
            <h2 className="mt-1 text-base font-bold text-[#17261F]">
              Recorded Crawls &amp; Cooked iPXE Menus (AUX / 1wise Only)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#53645B]">
              Verified crawl sweeps, source runs, candidate probes, and iPXE menus cooked with 1wise hosted models
              are archived here so operators can inspect and export shared discoveries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void cargarRegistro()}
              disabled={cargando}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-white px-3 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${cargando ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={exportarRegistroJson}
              disabled={!registro}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export Registry JSON
            </button>
          </div>
        </div>

        <div
          data-testid="registry-client-paid-privacy-banner"
          className="flex items-start gap-2.5 rounded-md border border-[#C6D8CC] bg-[#F3F8F4] px-3.5 py-2.5 text-xs text-[#17261F]"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#28523D]" aria-hidden="true" />
          <span>
            <strong className="font-semibold">Client-Paid Privacy Rule:</strong> When you pay for your own Origin API
            (Insert Coin), your requests, keys, outputs, and cooked iPXE menus stay strictly private and are{' '}
            <strong>never recorded</strong> in this registry (<code className="font-mono">record_client_paid_api: false</code>).
            If the client pays, it is none of our business.
          </span>
        </div>

        {error && (
          <div className="rounded-md border border-[#E5B8B3] bg-[#FDF4F3] px-3.5 py-2.5 text-xs text-[#8C2D23]">
            {error}
          </div>
        )}
      </div>

      {/* Dos columnas: Rastreos registrados y Menús iPXE registrados */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Columna 1: Historial de Crawls */}
        <div className="rounded-lg border border-[#D7DFD8] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E4EAE5] bg-[#FAFBF9] px-4 py-3">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#17261F]">
                Recorded Crawls
              </h3>
            </div>
            <span className="font-mono text-xs text-[#53645B] tabular-nums" data-testid="registry-crawls-count">
              {registro?.totals.crawls ?? 0} archived
            </span>
          </div>

          {!registro || registro.crawls.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#53645B]">
              No AUX crawl sweeps recorded yet. Run a C:1–C:3 crawl or URL probe to log discoveries here.
            </div>
          ) : (
            <div className="divide-y divide-[#EDF1EE] max-h-[520px] overflow-y-auto">
              {registro.crawls.map((item) => (
                <div key={item.id} className="px-4 py-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#17261F]">{item.target_id}</span>
                    <span className="font-mono text-[11px] text-[#53645B] tabular-nums">
                      C:{item.level} · {item.status}
                      {item.http_status ? ` (${item.http_status})` : ''}
                      {item.discovered_variants > 0 ? ` · +${item.discovered_variants} variants` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#53645B]">{item.summary}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#73847A]">
                    <span>
                      {item.kind} · {item.family || 'catalog'}
                    </span>
                    <span>{item.recorded_at.replace('T', ' ').slice(0, 19)} UTC</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Columna 2: Menús iPXE registrados */}
        <div className="rounded-lg border border-[#D7DFD8] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E4EAE5] bg-[#FAFBF9] px-4 py-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#17261F]">
                Recorded iPXE Menus
              </h3>
            </div>
            <span className="font-mono text-xs text-[#53645B] tabular-nums" data-testid="registry-menus-count">
              {registro?.totals.menus ?? 0} archived
            </span>
          </div>

          {!registro || registro.menus.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#53645B]">
              No 1wise / AUX iPXE menus archived yet. Menus cooked with 1wise hosted models or saved from AUX appear here
              (client-paid Origin API menus remain strictly private).
            </div>
          ) : (
            <div className="divide-y divide-[#EDF1EE] max-h-[520px] overflow-y-auto">
              {registro.menus.map((menu) => (
                <div key={menu.id} className="px-4 py-3 text-xs space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#17261F]">{menu.title}</p>
                      <p className="font-mono text-[11px] text-[#53645B]">
                        {menu.recipe_id} · {menu.family} {menu.release} ({menu.architecture}) · {menu.model || menu.origin}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copiarComandos(menu.id, menu.commands)}
                      className="inline-flex items-center gap-1 rounded border border-[#C6D1C8] bg-white px-2 py-1 text-[11px] font-medium text-[#17261F] hover:border-[#28523D]"
                    >
                      {copiadoId === menu.id ? (
                        <>
                          <Check className="h-3 w-3 text-[#1F6A44]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          Copy #!ipxe
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded border border-[#E4EAE5] bg-[#FAFBF9] p-2.5 font-mono text-[11px] leading-relaxed text-[#17261F]">
                    {menu.commands}
                  </pre>
                  <p className="font-mono text-[10px] text-[#73847A]">
                    {menu.origin} · {menu.recorded_at.replace('T', ' ').slice(0, 19)} UTC
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
