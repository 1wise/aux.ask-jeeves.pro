/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · INSPECTOR DE LA MATRIZ PASCDE DE 24 BITS
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Permite inspeccionar y editar en vivo los 24 bits PASCDE de un recurso del
 *   catálogo:
 *   - Cuarteto editable P (bits 23..20): prioridad operativa.
 *   - Cuartetos observados A y S (bits 19..12): solo lectura con estado
 *     indeterminado cuando no existe observación `checkstatus`.
 *   - Cuartetos editables C, D y E (bits 11..0): rastreo, descarga y destino.
 *   También genera el plan CLI derivado, permite registrar evidencia de arranque
 *   hasta login (`aux-boot-evidence-v1`, bit S:8) e inspeccionar el JSON bruto.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - verbum24          (lat. palabra 24b)   : palabra hexadecimal PASCDE
 *   - praxis            (gr. πρᾶξις, acción) : acciones derivadas de política
 *   - testimonium       (lat. atestación)    : evidencia de arranque S:8
 *   - ambitus           (lat. entorno)       : entorno de prueba (QEMU/HW)
 *   - kryptos           (gr. κρυπτός, hash)  : huella SHA-256 del registro privado
 *   - chronosRef        (gr. χρόνος, tiempo) : temporizador de copia al portapapeles
 *   - casilla           (cast. casilla)      : checkbox triestado de un bit
 * ============================================================================
 */

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, RotateCcw } from 'lucide-react';
import type { BootEvidence, CatalogEntry, PolicyPreset } from '../types/aux';
import {
  RASCDE_BITS,
  RASCDE_GROUPS,
  decodePolicyActions,
  encodeWord24,
  formatBytes,
  isBitSet,
  isObservationKnown,
  togglePolicyBit,
  togglePriorityBit,
} from '../lib/policy24';
import { validateBootEvidence } from '../lib/ipxe';
import { copyToClipboard } from '../utils/download';

/** Propiedades del inspector PASCDE de 24 bits (contrato público estable). */
interface RascdeInspectorProps {
  entry: CatalogEntry;
  presets: PolicyPreset[];
  onUpdatePolicy: (resourceId: string, nextPolicy: string) => void;
  onUpdatePriority: (resourceId: string, nextPriority: string) => void;
  onRecordBootEvidence: (resourceId: string, evidence: BootEvidence) => void;
  onResetPolicy: (resourceId: string) => void;
  isModified: boolean;
}

/**
 * Casilla de verificación triestado para un bit PASCDE.
 * Sincroniza la propiedad DOM `indeterminate` cuando el bit observado es desconocido.
 */
function CasillaBit({
  marcado,
  indeterminado,
  deshabilitado,
  etiquetaAria,
  alCambiar,
}: {
  marcado: boolean;
  indeterminado: boolean;
  deshabilitado: boolean;
  etiquetaAria: string;
  alCambiar: (siguiente: boolean) => void;
}) {
  const referencia = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (referencia.current) {
      referencia.current.indeterminate = indeterminado;
    }
  }, [indeterminado]);

  return (
    <input
      ref={referencia}
      type="checkbox"
      checked={marcado}
      disabled={deshabilitado}
      aria-label={etiquetaAria}
      onChange={(evento) => alCambiar(evento.target.checked)}
      className="h-4 w-4 cursor-pointer rounded border-[#9EB0A3] accent-[#28523D] disabled:cursor-not-allowed disabled:opacity-60"
    />
  );
}

/**
 * Inspector interactivo de 24 bits PASCDE, plan CLI y atestación de arranque.
 */
export function RascdeInspector({
  entry,
  presets,
  onUpdatePolicy,
  onUpdatePriority,
  onRecordBootEvidence,
  onResetPolicy,
  isModified,
}: RascdeInspectorProps) {
  const [mostrarFormularioTestimonium, setMostrarFormularioTestimonium] = useState(false);
  const [ambitusEntrada, setAmbitusEntrada] = useState('QEMU/KVM OVMF (x86_64)');
  const [firmwareEntrada, setFirmwareEntrada] = useState<'UEFI' | 'BIOS' | 'UEFI + Secure Boot'>('UEFI');
  const [kryptosLogEntrada, setKryptosLogEntrada] = useState('');
  const [notaOperadorEntrada, setNotaOperadorEntrada] = useState('');
  const [erroresTestimonium, setErroresTestimonium] = useState<string[]>([]);
  const [planCopiado, setPlanCopiado] = useState(false);
  const [mostrarJsonBruto, setMostrarJsonBruto] = useState(false);

  const chronosCopiaRef = useRef<number | null>(null);

  // Reinicia el formulario de atestación y errores al cambiar de recurso inspeccionado
  useEffect(() => {
    setMostrarFormularioTestimonium(false);
    setErroresTestimonium([]);
    setKryptosLogEntrada('');
    setNotaOperadorEntrada('');
  }, [entry.id]);

  // Limpia el temporizador de confirmación de copia al desmontar
  useEffect(() => {
    return () => {
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
    };
  }, []);

  const verbum24 = encodeWord24(entry.policy, entry.availability, entry.state, entry.priority || '0');
  const praxis = decodePolicyActions(entry.policy, entry.id);

  /** Conmuta un bit editable: cuarteto P (23..20) o cuartetos CDE (11..0). */
  const manejarConmutacionBit = (bit: number, activado: boolean) => {
    if (bit >= 20 && bit <= 23) {
      const siguientePrioridad = togglePriorityBit(entry.priority || '0', bit, activado);
      onUpdatePriority(entry.id, siguientePrioridad);
      return;
    }
    const siguientePolitica = togglePolicyBit(entry.policy, bit, activado);
    onUpdatePolicy(entry.id, siguientePolitica);
  };

  /** Copia el plan CLI generado al portapapeles con confirmación temporal limpia. */
  const manejarCopiarCli = async () => {
    const copiado = await copyToClipboard(praxis.cliPlan.join('\n'));
    if (copiado) {
      setPlanCopiado(true);
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
      chronosCopiaRef.current = window.setTimeout(() => {
        setPlanCopiado(false);
        chronosCopiaRef.current = null;
      }, 1800);
    }
  };

  /** Valida y registra la atestación `aux-boot-evidence-v1` (activa S:8 Login). */
  const manejarEnvioTestimonium = (evento: React.FormEvent) => {
    evento.preventDefault();
    const resultado = validateBootEvidence({
      resource_id: entry.id,
      identity: entry.identity,
      environment: ambitusEntrada,
      firmware: firmwareEntrada,
      log_sha256: kryptosLogEntrada,
      operator_note: notaOperadorEntrada,
    });
    if (resultado.errors.length > 0 || !resultado.evidence) {
      setErroresTestimonium(resultado.errors);
      return;
    }
    setErroresTestimonium([]);
    onRecordBootEvidence(entry.id, resultado.evidence);
    setMostrarFormularioTestimonium(false);
    setKryptosLogEntrada('');
    setNotaOperadorEntrada('');
  };

  /** Rellena un digest SHA-256 determinista de muestra (64 hex) para pruebas de operador. */
  const rellenarHashEjemplo = () => {
    const semilla = Array.from(entry.id)
      .map((caracter) => caracter.charCodeAt(0).toString(16).padStart(2, '0'))
      .join('');
    setKryptosLogEntrada(
      (semilla + 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0').slice(0, 64),
    );
  };

  return (
    <section
      aria-label={`PASCDE inspector for ${entry.id}`}
      className="rounded-lg border border-[#D7DFD8] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4EAE5] pb-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-[#53645B]">
            {entry.family} · {entry.release} · {entry.architecture} · {entry.artifact_type} ·{' '}
            {formatBytes(entry.size_bytes)}
          </p>
          <h2 className="mt-1 break-words text-xl font-bold text-[#17261F]">{entry.name}</h2>
          <p className="mt-1 font-mono text-xs text-[#53645B] break-all">ID: {entry.id}</p>
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className="text-[11px] font-medium text-[#53645B]">24-Bit PASCDE Word</span>
          <output
            aria-label={`PASCDE word ${entry.id}`}
            data-testid="rascde-word"
            className="font-mono text-2xl font-bold tracking-wider text-[#17261F] tabular-nums"
          >
            <span className="text-[#3B4A82]">{verbum24.slice(0, 1)}</span>
            <span className="text-[#0E7490]">{verbum24.slice(1, 3)}</span>
            <span className="text-[#C26D42]">{verbum24.slice(3)}</span>
          </output>
          <span className="font-mono text-[11px] text-[#53645B] tabular-nums">
            P={verbum24.slice(0, 1)} · AS={verbum24.slice(1, 3)} (obs) · CDE={entry.policy} (policy)
          </span>
        </div>
      </div>

      {/* Perfiles predefinidos de política CDE */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#53645B]">Apply CDE Preset:</span>
          {presets.map((perfil) => {
            const activo = entry.policy.toUpperCase() === perfil.policy.toUpperCase();
            return (
              <button
                key={perfil.id}
                type="button"
                onClick={() => onUpdatePolicy(entry.id, perfil.policy)}
                title={perfil.description}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activo
                    ? 'border-[#28523D] bg-[#28523D] text-white'
                    : 'border-[#D7DFD8] bg-[#F6F7F5] text-[#17261F] hover:border-[#28523D]'
                }`}
              >
                <span className="font-mono">{perfil.policy}</span> · {perfil.name.split('/')[0].trim()}
              </button>
            );
          })}
        </div>

        {isModified && (
          <button
            type="button"
            onClick={() => onResetPolicy(entry.id)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#53645B] hover:text-[#17261F] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset to seed
          </button>
        )}
      </div>

      {/* Matriz de 24 bits (P y C, D, E editables | A, S observaciones solo lectura) */}
      <div className="mt-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3" aria-label={`24 bits for ${entry.id}`}>
          {RASCDE_GROUPS.map((grupo) => {
            const bitsDelGrupo = RASCDE_BITS.filter((b) => b.group === grupo.id);
            const esPolitica = grupo.kind === 'policy';
            const colorLeyenda =
              grupo.id === 'P' ? 'text-[#3B4A82]' : esPolitica ? 'text-[#C26D42]' : 'text-[#0E7490]';
            return (
              <fieldset
                key={grupo.id}
                className={`rounded-md border p-3.5 ${
                  esPolitica ? 'border-[#CBD5CE] bg-[#FCFDFC]' : 'border-[#D9E2EC] bg-[#F6F9FB]'
                }`}
              >
                <legend className="px-1.5 text-xs font-semibold text-[#17261F]">
                  <span className={`font-mono ${colorLeyenda}`}>{grupo.id}</span> · {grupo.label}
                </legend>
                <p className="mb-2.5 text-[11px] text-[#53645B]">
                  {grupo.id === 'P'
                    ? 'Editable priority (bits 23–20)'
                    : esPolitica
                      ? 'Editable policy'
                      : 'Observed (read-only)'}
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {bitsDelGrupo.map((descriptor) => {
                    const marcado = isBitSet(verbum24, descriptor.bit);
                    const conocido = isObservationKnown(entry.known_mask, descriptor.bit);
                    const indeterminado = descriptor.readonly && !conocido;
                    return (
                      <label
                        key={descriptor.bit}
                        title={
                          indeterminado
                            ? `${descriptor.description} (Unknown — no active checkstatus observation.)`
                            : descriptor.description
                        }
                        className="flex flex-col items-center justify-end gap-1.5 rounded px-1 py-1.5 text-center hover:bg-black/[0.03]"
                      >
                        <span className="font-mono text-[10px] text-[#53645B] tabular-nums">{descriptor.bit}</span>
                        <span className="text-[11px] font-medium leading-tight text-[#17261F]">{descriptor.label}</span>
                        <CasillaBit
                          marcado={marcado}
                          indeterminado={indeterminado}
                          deshabilitado={descriptor.readonly}
                          etiquetaAria={`${entry.id} ${grupo.id} ${descriptor.label} bit ${descriptor.bit}`}
                          alCambiar={(siguiente) => manejarConmutacionBit(descriptor.bit, siguiente)}
                        />
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      </div>

      <p className="mt-2 text-xs text-[#53645B]">
        P (bits 23–20) and CDE (bits 11–0) are editable. A dash (indeterminate) on observation bits A/S means no active
        checkstatus evidence — never assumed absent.
      </p>

      {/* Reglas combinatorias derivadas y plan CLI */}
      <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#E4EAE5] pt-5 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-[#17261F]">Derived Policy Behavior (SCHEMA-8)</h3>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <div>
              <dt className="text-[#53645B]">Crawler Level (C:9-8)</dt>
              <dd className="font-mono font-medium text-[#17261F] tabular-nums">
                Level {praxis.crawlLevel} {praxis.resolve ? '· Resolve enabled' : ''}
              </dd>
            </div>
            <div>
              <dt className="text-[#53645B]">Desired Targets (E)</dt>
              <dd className="font-mono font-medium text-[#17261F]">
                {praxis.locations.length > 0 ? praxis.locations.join(', ') : 'None (cache only)'}
              </dd>
            </div>
            <div>
              <dt className="text-[#53645B]">HTTP Audit</dt>
              <dd className="font-medium text-[#17261F]">
                {entry.audit.verified
                  ? `Verified (HTTP ${entry.audit.http_status ?? 200})`
                  : `${entry.audit.status} (unverified)`}
              </dd>
            </div>
            <div>
              <dt className="text-[#53645B]">Boot Login Test (S:8)</dt>
              <dd
                className={`font-medium ${
                  entry.audit.boot_test === 'login-reached' ? 'text-[#1F6A44]' : 'text-[#53645B]'
                }`}
              >
                {entry.audit.boot_test === 'login-reached' ? 'Attested (login-reached)' : 'Not tested'}
              </dd>
            </div>
          </dl>

          {praxis.notes.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-[#E4EAE5] pt-3 text-xs leading-relaxed text-[#394A41]">
              {praxis.notes.map((nota, indice) => (
                <li key={indice}>• {nota}</li>
              ))}
            </ul>
          )}

          {/* Atestación de arranque hasta login (aux-boot-evidence-v1) */}
          <div className="mt-4 border-t border-[#E4EAE5] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#17261F]">
                <ShieldCheck className="h-4 w-4 text-[#28523D]" aria-hidden="true" />
                Boot-to-Login Attestation (aux-boot-evidence-v1)
              </div>
              <button
                type="button"
                onClick={() => setMostrarFormularioTestimonium((visible) => !visible)}
                className="rounded-md border border-[#CBD5CE] bg-[#F6F7F5] px-2.5 py-1 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
              >
                {mostrarFormularioTestimonium
                  ? 'Cancel'
                  : entry.boot_evidence
                    ? 'Update Attestation'
                    : 'Record Boot Test'}
              </button>
            </div>

            {entry.boot_evidence && !mostrarFormularioTestimonium && (
              <div className="mt-2 rounded-md border border-[#CFE2D5] bg-[#F4F9F5] p-3 text-xs text-[#1D402E]">
                <p className="font-medium">
                  Login reached · {entry.boot_evidence.firmware} · {entry.boot_evidence.environment}
                </p>
                <p className="mt-1 font-mono text-[11px] break-all text-[#395B48]">
                  Private log SHA-256: {entry.boot_evidence.log_sha256}
                </p>
              </div>
            )}

            {mostrarFormularioTestimonium && (
              <form onSubmit={manejarEnvioTestimonium} className="mt-3 space-y-3 rounded-md border border-[#D7DFD8] bg-[#F9FAF8] p-3.5">
                <p className="text-xs text-[#53645B]">
                  Records operator attestation for <code className="font-mono">checkstatus --record-test</code>. Private
                  log paths are never published — only the SHA-256 digest is stored.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-[#17261F]">
                    Test Environment
                    <input
                      type="text"
                      value={ambitusEntrada}
                      onChange={(evento) => setAmbitusEntrada(evento.target.value)}
                      placeholder="QEMU/KVM OVMF or hardware model"
                      className="mt-1 w-full rounded border border-[#BCC9C0] bg-white px-2.5 py-1.5 text-xs text-[#17261F]"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#17261F]">
                    Firmware Mode
                    <select
                      value={firmwareEntrada}
                      onChange={(evento) =>
                        setFirmwareEntrada(evento.target.value as 'UEFI' | 'BIOS' | 'UEFI + Secure Boot')
                      }
                      className="mt-1 w-full rounded border border-[#BCC9C0] bg-white px-2.5 py-1.5 text-xs text-[#17261F]"
                    >
                      <option value="UEFI">UEFI</option>
                      <option value="BIOS">BIOS (Legacy)</option>
                      <option value="UEFI + Secure Boot">UEFI + Secure Boot</option>
                    </select>
                  </label>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="boot-log-sha256" className="text-xs font-medium text-[#17261F]">
                      Private Log SHA-256 (64 hex chars)
                    </label>
                    <button
                      type="button"
                      onClick={rellenarHashEjemplo}
                      className="text-[11px] font-medium text-[#28523D] hover:underline"
                    >
                      Insert sample digest
                    </button>
                  </div>
                  <input
                    id="boot-log-sha256"
                    type="text"
                    value={kryptosLogEntrada}
                    onChange={(evento) => setKryptosLogEntrada(evento.target.value)}
                    placeholder="64 hexadecimal characters"
                    className="mt-1 w-full rounded border border-[#BCC9C0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
                  />
                </div>
                <label className="block text-xs font-medium text-[#17261F]">
                  Operator Note (optional)
                  <input
                    type="text"
                    value={notaOperadorEntrada}
                    onChange={(evento) => setNotaOperadorEntrada(evento.target.value)}
                    placeholder="Reached installer login prompt over serial + VGA"
                    className="mt-1 w-full rounded border border-[#BCC9C0] bg-white px-2.5 py-1.5 text-xs text-[#17261F]"
                  />
                </label>

                {erroresTestimonium.length > 0 && (
                  <div role="alert" className="rounded border border-[#DFB5AE] bg-[#FFF5F3] px-3 py-2 text-xs text-[#8C2D1F]">
                    {erroresTestimonium.map((err) => (
                      <p key={err}>{err}</p>
                    ))}
                  </div>
                )}

                <button
                  type="submit"
                  className="rounded-md bg-[#28523D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E]"
                >
                  Confirm Login Reached (Set S:8)
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Columna derecha: Plan de ejecución CLI y procedencia del artefacto */}
        <div className="flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#17261F]">Generated CLI Execution Plan</h3>
              <button
                type="button"
                onClick={manejarCopiarCli}
                className="inline-flex items-center gap-1.5 rounded border border-[#D7DFD8] bg-[#F6F7F5] px-2.5 py-1 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
              >
                {planCopiado ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                {planCopiado ? 'Copied' : 'Copy Plan'}
              </button>
            </div>
            <pre className="mt-2.5 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-3.5 font-mono text-xs leading-relaxed text-[#17261F]">
              {praxis.cliPlan.join('\n')}
            </pre>
          </div>

          <div className="border-t border-[#E4EAE5] pt-3 text-xs">
            <h4 className="font-semibold text-[#17261F]">Artifact Provenance & Digests</h4>
            <dl className="mt-2 space-y-1.5">
              <div className="flex flex-col gap-0.5">
                <dt className="text-[#53645B]">Original URL</dt>
                <dd className="break-all font-mono text-[11px]">
                  {entry.original_url ? (
                    <a
                      href={entry.original_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#28523D] hover:underline"
                    >
                      {entry.original_url}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    'Unresolved reference'
                  )}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-[#53645B]">SHA-256 Digest</dt>
                <dd className="break-all font-mono text-[11px] text-[#17261F]">
                  {entry.sha256 || 'Pending upstream resolution'}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => setMostrarJsonBruto((visible) => !visible)}
              className="mt-3 text-xs font-medium text-[#3B4A82] hover:underline"
            >
              {mostrarJsonBruto ? 'Hide full JSON record' : 'Inspect full JSON record'}
            </button>
            {mostrarJsonBruto && (
              <pre className="mt-2 max-h-56 overflow-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-3 font-mono text-[11px] text-[#17261F]">
                {JSON.stringify(entry, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
