/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · GENERADOR DE PERFILES E INSTALADOR DE SISTEMAS OPERATIVOS
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Constructor interactivo de perfiles reproducibles (`aux-setup` / `aux-profile`)
 *   sobre catálogos nativos de Debian (tasksel), Fedora (comps) y Alpine (apk).
 *   Valida identidad explícita sin incrustar contraseñas, compila el guion
 *   resultante en tiempo real y exporta `aux-selection.json` o el perfil final.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - electio          (lat. selección)       : selección activa del operador
 *   - codexSoftware    (lat. catálogo nativo) : catálogo de la distribución activa
 *   - fabrica          (lat. salida compilada): perfil generado (preseed/ks/sh)
 *   - erroresValidatio (lat. errores)         : lista de incidencias de validación
 *   - chronosRef       (gr. χρόνος, tiempo)   : temporizador de confirmación de copia
 *   - notaDestino      (cast. aviso destino)  : explicación del modo de despliegue
 * ============================================================================
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, AlertTriangle } from 'lucide-react';
import type { InstallMode, InstallerSelection, SoftwareCatalog } from '../types/aux';
import {
  AUX_ROLES,
  generateProfileScript,
  validateInstallerSelection,
} from '../lib/installer';
import { copyToClipboard, downloadJsonFile, downloadTextFile } from '../utils/download';

/** Propiedades de la vista InstallerView (contrato público estable). */
interface InstallerViewProps {
  catalogs: Record<'alpine' | 'debian' | 'fedora', SoftwareCatalog>;
  templates: Record<'alpine' | 'debian' | 'fedora', string>;
}

/** Grupos nativos iniciales recomendados por distribución. */
const GRUPOS_BASE_POR_DISTRO: Record<'alpine' | 'debian' | 'fedora', string[]> = {
  debian: ['standard', 'xfce-desktop'],
  fedora: ['core', 'networkmanager-submodules'],
  alpine: ['base'],
};

/**
 * Vista interactiva para componer, validar y exportar perfiles de instalación AUX.
 */
export function InstallerView({ catalogs, templates }: InstallerViewProps) {
  const [electio, setElectio] = useState<InstallerSelection>({
    distribution: 'debian',
    mode: 'root',
    root: '/mnt/aux-target',
    iso: '/var/cache/aux/debian-testing-amd64-netinst.iso',
    output: '/tmp/aux-custom.iso',
    iso_sha256: 'd1eb69349237e6738ea2354cb15314069ae91ed5dffb116e903fd0bc28af26d0',
    environment: 'xfce-desktop-environment',
    groups: GRUPOS_BASE_POR_DISTRO.debian,
    roles: ['aux-assist', 'aux-rescue'],
    identity: {
      hostname: 'aux-workstation',
      locale: 'en_US.UTF-8',
      timezone: 'Europe/Andorra',
      user: 'operator',
    },
  });

  const [consultaGrupos, setConsultaGrupos] = useState('');
  const [mostrarAvanzados, setMostrarAvanzados] = useState(false);
  const [erroresValidatio, setErroresValidatio] = useState<string[]>([]);
  const [perfilCopiado, setPerfilCopiado] = useState(false);
  const chronosCopiaRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
    };
  }, []);

  const codexSoftware = catalogs[electio.distribution];

  /** Cambia de distribución restableciendo entorno base, grupos iniciales y filtros. */
  const manejarCambioDistro = (distro: 'alpine' | 'debian' | 'fedora') => {
    setConsultaGrupos('');
    setMostrarAvanzados(false);
    setErroresValidatio([]);
    const catalogoDistro = catalogs[distro];
    const entornoBase = distro === 'fedora' ? catalogoDistro.environments[0]?.id || '' : '';
    const gruposBase =
      distro === 'fedora'
        ? catalogoDistro.environments[0]?.default?.slice() || GRUPOS_BASE_POR_DISTRO.fedora
        : GRUPOS_BASE_POR_DISTRO[distro];

    setElectio((previo) => ({
      ...previo,
      distribution: distro,
      environment: entornoBase,
      groups: gruposBase,
    }));
  };

  /** Actualiza el entorno base de Fedora cargando sus grupos por defecto. */
  const manejarCambioEntorno = (entornoId: string) => {
    const entorno = codexSoftware.environments.find((e) => e.id === entornoId);
    setElectio((previo) => ({
      ...previo,
      environment: entornoId,
      groups: entorno?.default?.slice() || [],
    }));
  };

  /** Activa o desactiva un grupo nativo (y retira subtareas hijas en Debian). */
  const conmutarGrupo = (grupoId: string) => {
    setElectio((previo) => {
      const conjunto = new Set(previo.groups);
      if (conjunto.has(grupoId)) {
        conjunto.delete(grupoId);
        if (previo.distribution === 'debian') {
          for (const hijo of codexSoftware.groups) {
            if (hijo.parents.includes(grupoId)) conjunto.delete(hijo.id);
          }
        }
      } else {
        conjunto.add(grupoId);
      }
      return { ...previo, groups: Array.from(conjunto) };
    });
  };

  /** Activa o desactiva un rol operativo de la suite AUX. */
  const conmutarRol = (rolId: string) => {
    setElectio((previo) => {
      const conjunto = new Set(previo.roles);
      if (conjunto.has(rolId)) conjunto.delete(rolId);
      else conjunto.add(rolId);
      return { ...previo, roles: Array.from(conjunto) };
    });
  };

  /** Lista de grupos nativos filtrada por visibilidad y consulta de texto. */
  const gruposVisibles = useMemo(() => {
    const aguja = consultaGrupos.trim().toLowerCase();
    return codexSoftware.groups.filter((grupo) => {
      if (!mostrarAvanzados) {
        if (electio.distribution === 'debian' && grupo.section === 'l10n') return false;
        if (electio.distribution === 'fedora' && !grupo.visible) return false;
      }
      if (!aguja) return true;
      return `${grupo.id} ${grupo.label} ${grupo.description}`.toLowerCase().includes(aguja);
    });
  }, [codexSoftware, consultaGrupos, mostrarAvanzados, electio.distribution]);

  /** Perfil final compilado dinámicamente según la selección actual. */
  const fabrica = useMemo(
    () => generateProfileScript(electio, codexSoftware, templates),
    [electio, codexSoftware, templates],
  );

  /** Valida la selección y descarga `aux-selection.json`. */
  const manejarDescargarSeleccion = () => {
    const errores = validateInstallerSelection(electio);
    setErroresValidatio(errores);
    if (errores.length > 0) return;
    downloadJsonFile('aux-selection.json', {
      schema: 'aux-selection-v1',
      ...electio,
      resolved_packages: fabrica.packages,
    });
  };

  /** Valida la selección y descarga el perfil nativo generado. */
  const manejarDescargarPerfil = () => {
    const errores = validateInstallerSelection(electio);
    setErroresValidatio(errores);
    if (errores.length > 0) return;
    downloadTextFile(fabrica.filename, fabrica.content);
  };

  /** Valida la selección y copia el perfil generado al portapapeles. */
  const manejarCopiarPerfil = async () => {
    const errores = validateInstallerSelection(electio);
    setErroresValidatio(errores);
    if (errores.length > 0) return;
    const copiado = await copyToClipboard(fabrica.content);
    if (copiado) {
      setPerfilCopiado(true);
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
      chronosCopiaRef.current = window.setTimeout(() => {
        setPerfilCopiado(false);
        chronosCopiaRef.current = null;
      }, 1800);
    }
  };

  const notaDestino =
    electio.mode === 'existing'
      ? 'TARGET: CURRENT HOST SYSTEM. Installs selected packages and services directly onto the running host where aux-setup is invoked.'
      : electio.mode === 'iso' && electio.distribution === 'alpine'
        ? 'Preserves setup-alpine and adds /aux/profile/apply-alpine.sh for explicit post-install execution.'
        : electio.mode === 'root'
          ? 'Prepares a fresh base root in an empty directory (apk/dnf/debootstrap). Disk partitioning and bootloader stay explicit.'
          : 'Builds a customized official installer ISO with verified source SHA-256 digest.';

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D7DFD8] pb-5">
        <p className="text-xs font-medium text-[#53645B]">aux-setup · aux-profile · Native Distro Catalogs</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17261F]">OS Installer & Profile Builder</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#53645B]">
          Compose reproducible software selections from native Debian tasksel, Fedora comps, or Alpine apk collections,
          attach AUX operator roles, and export validated installation profiles.
        </p>
      </div>

      {erroresValidatio.length > 0 && (
        <div
          role="alert"
          data-testid="installer-errors"
          className="rounded-md border border-[#E5BCB5] bg-[#FFF5F3] p-4 text-xs text-[#8C2D1F]"
        >
          <p className="font-semibold">Fix the following validation errors before exporting:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            {erroresValidatio.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Izquierda: Controles de configuración */}
        <div className="space-y-6 lg:col-span-7">
          {/* 1. Distribución y modo de despliegue */}
          <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
            <h2 className="text-base font-semibold text-[#17261F]">1. Distribution & Deployment Target</h2>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-medium text-[#53645B]">Distribution</span>
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-md bg-[#EEF2EE] p-1" role="group" aria-label="Distribution selector">
                  {(
                    [
                      ['debian', 'Debian'],
                      ['fedora', 'Fedora'],
                      ['alpine', 'Alpine'],
                    ] as const
                  ).map(([distro, rotulo]) => (
                    <button
                      key={distro}
                      type="button"
                      onClick={() => manejarCambioDistro(distro)}
                      className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        electio.distribution === distro
                          ? 'bg-white text-[#17261F] shadow-xs'
                          : 'text-[#53645B] hover:text-[#17261F]'
                      }`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-[#53645B] tabular-nums">
                  {codexSoftware.distribution} {codexSoftware.release} · {codexSoftware.architecture} ·{' '}
                  {codexSoftware.groups.length} native groups
                </p>
              </div>

              <div>
                <label htmlFor="install-mode" className="block text-xs font-medium text-[#53645B]">
                  Deployment Mode
                </label>
                <select
                  id="install-mode"
                  value={electio.mode}
                  onChange={(evento) => {
                    setErroresValidatio([]);
                    setElectio((previo) => ({ ...previo, mode: evento.target.value as InstallMode }));
                  }}
                  className="mt-1.5 w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-sm text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
                >
                  <option value="root">New Root Directory (chroot / apk --root)</option>
                  <option value="iso">Customized Official Installer ISO</option>
                  <option value="existing">Current Running Host System</option>
                </select>
              </div>
            </div>

            <div
              className={`mt-4 rounded-md border p-3 text-xs leading-relaxed ${
                electio.mode === 'existing'
                  ? 'border-[#D99B72] bg-[#FFF5EE] font-medium text-[#7A3516]'
                  : 'border-[#E1E7E2] bg-[#F7F9F7] text-[#394A41]'
              }`}
            >
              {electio.mode === 'existing' && (
                <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />
              )}
              {notaDestino}
            </div>

            {electio.mode === 'root' && (
              <div className="mt-4">
                <label htmlFor="target-root" className="block text-xs font-medium text-[#17261F]">
                  New Root Directory Path (absolute, distinct from /)
                </label>
                <input
                  id="target-root"
                  type="text"
                  value={electio.root}
                  onChange={(evento) => setElectio((previo) => ({ ...previo, root: evento.target.value }))}
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                />
              </div>
            )}

            {electio.mode === 'iso' && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[#17261F]">
                  Source Official ISO Path
                  <input
                    type="text"
                    value={electio.iso}
                    onChange={(evento) => setElectio((previo) => ({ ...previo, iso: evento.target.value }))}
                    className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                  />
                </label>
                <label className="block text-xs font-medium text-[#17261F]">
                  Output ISO Path
                  <input
                    type="text"
                    value={electio.output}
                    onChange={(evento) => setElectio((previo) => ({ ...previo, output: evento.target.value }))}
                    className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                  />
                </label>
                <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
                  Verified Source ISO SHA-256 (64 hex chars)
                  <input
                    type="text"
                    value={electio.iso_sha256}
                    onChange={(evento) => setElectio((previo) => ({ ...previo, iso_sha256: evento.target.value }))}
                    className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                  />
                </label>
              </div>
            )}
          </section>

          {/* 2. Identidad explícita del destino */}
          <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
            <h2 className="text-base font-semibold text-[#17261F]">2. Explicit Target Identity</h2>
            <p className="mt-1 text-xs text-[#53645B]">
              Passwords are never hardcoded in profiles — installers prompt interactively or lock the account until local{' '}
              <code className="font-mono">passwd</code>.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#17261F]">
                Hostname
                <input
                  type="text"
                  value={electio.identity.hostname}
                  onChange={(evento) =>
                    setElectio((previo) => ({
                      ...previo,
                      identity: { ...previo.identity, hostname: evento.target.value },
                    }))
                  }
                  placeholder="aux-node-01"
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                />
              </label>
              <label className="block text-xs font-medium text-[#17261F]">
                Personal Username
                <input
                  type="text"
                  value={electio.identity.user}
                  onChange={(evento) =>
                    setElectio((previo) => ({
                      ...previo,
                      identity: { ...previo.identity, user: evento.target.value },
                    }))
                  }
                  placeholder="operator"
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                />
              </label>
              <label className="block text-xs font-medium text-[#17261F]">
                Locale
                <input
                  type="text"
                  value={electio.identity.locale}
                  onChange={(evento) =>
                    setElectio((previo) => ({
                      ...previo,
                      identity: { ...previo.identity, locale: evento.target.value },
                    }))
                  }
                  placeholder="en_US.UTF-8"
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                />
              </label>
              <label className="block text-xs font-medium text-[#17261F]">
                IANA Timezone
                <input
                  type="text"
                  value={electio.identity.timezone}
                  onChange={(evento) =>
                    setElectio((previo) => ({
                      ...previo,
                      identity: { ...previo.identity, timezone: evento.target.value },
                    }))
                  }
                  placeholder="Europe/Andorra"
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
                />
              </label>
            </div>
          </section>

          {/* 3. Grupos de software nativos y roles AUX */}
          <section className="rounded-lg border border-[#D7DFD8] bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17261F]">3. Native Software Groups & AUX Add-ons</h2>
              <span className="font-mono text-xs text-[#53645B] tabular-nums">
                {electio.groups.length} groups · {electio.roles.length} roles · {fabrica.packages.length} packages
              </span>
            </div>

            {electio.distribution === 'fedora' && codexSoftware.environments.length > 0 && (
              <div className="mt-3">
                <label htmlFor="fedora-env" className="block text-xs font-medium text-[#17261F]">
                  Fedora Base Environment
                </label>
                <select
                  id="fedora-env"
                  value={electio.environment}
                  onChange={(evento) => manejarCambioEntorno(evento.target.value)}
                  className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-2 text-xs text-[#17261F]"
                >
                  <option value="">Groups only (no base environment)</option>
                  {codexSoftware.environments.map((entorno) => (
                    <option key={entorno.id} value={entorno.id}>
                      {entorno.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label htmlFor="group-search" className="sr-only">
                Search native software groups
              </label>
              <input
                id="group-search"
                type="search"
                value={consultaGrupos}
                onChange={(evento) => setConsultaGrupos(evento.target.value)}
                placeholder={`Filter ${electio.distribution} native groups...`}
                className="min-w-[200px] flex-1 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-3 py-1.5 text-xs text-[#17261F] focus:border-[#28523D] focus:bg-white focus:outline-none"
              />
              {electio.distribution !== 'alpine' && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#53645B]">
                  <input
                    type="checkbox"
                    checked={mostrarAvanzados}
                    onChange={(evento) => setMostrarAvanzados(evento.target.checked)}
                    className="h-3.5 w-3.5 accent-[#28523D]"
                  />
                  {electio.distribution === 'fedora' ? 'Show internal groups' : 'Show language tasks'}
                </label>
              )}
            </div>

            <div className="mt-3 max-h-64 overflow-y-auto rounded-md border border-[#DFE6E0] divide-y divide-[#EDF1EE]">
              {gruposVisibles.map((grupo) => {
                const marcado = electio.groups.includes(grupo.id);
                return (
                  <label
                    key={grupo.id}
                    className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 text-xs transition-colors ${
                      marcado ? 'bg-[#F2F7F4]' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => conmutarGrupo(grupo.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[#28523D]"
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-[#17261F]">{grupo.label}</span>
                      <span className="ml-2 font-mono text-[11px] text-[#607268]">{grupo.id}</span>
                      {grupo.description && grupo.description !== grupo.label && (
                        <span className="mt-0.5 block text-[11px] text-[#53645B]">{grupo.description}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="mt-5 border-t border-[#E4EAE5] pt-4">
              <h3 className="text-xs font-semibold text-[#17261F]">AUX Suite Operator Roles</h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {AUX_ROLES.map((rol) => {
                  const marcado = electio.roles.includes(rol.id);
                  return (
                    <label
                      key={rol.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-colors ${
                        marcado
                          ? 'border-[#28523D] bg-[#F3F8F5]'
                          : 'border-[#DDE4DE] bg-[#FAFBF9] hover:border-[#A6B7AB]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={() => conmutarRol(rol.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#28523D]"
                      />
                      <span>
                        <span className="font-medium text-[#17261F]">{rol.label}</span>
                        <span className="mt-0.5 block text-[11px] text-[#53645B]">{rol.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Derecha: Perfil generado en vivo y comandos CLI */}
        <div className="space-y-4 lg:col-span-5">
          <section className="sticky top-6 rounded-lg border border-[#D7DFD8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EAE5] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[#17261F]">Generated Output</h2>
                <p className="font-mono text-xs text-[#28523D]">{fabrica.filename}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={manejarCopiarPerfil}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
                >
                  {perfilCopiado ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                  {perfilCopiado ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={manejarDescargarPerfil}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Profile
                </button>
              </div>
            </div>

            <pre
              data-testid="generated-profile-preview"
              className="mt-3 max-h-[360px] overflow-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-3.5 font-mono text-[11px] leading-relaxed text-[#17261F]"
            >
              {fabrica.content}
            </pre>

            <div className="mt-4 border-t border-[#E4EAE5] pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#17261F]">aux-setup Execution Commands</h3>
                <button
                  type="button"
                  onClick={manejarDescargarSeleccion}
                  className="text-xs font-medium text-[#3B4A82] hover:underline whitespace-nowrap shrink-0"
                >
                  Download aux-selection.json
                </button>
              </div>
              <pre className="mt-2 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-3 font-mono text-[11px] leading-relaxed text-[#17261F]">
{`# 1. Inspect dry-run plan (no disk writes)
python3 aux-setup --selection aux-selection.json

# 2. Apply explicitly after reviewing plan
sudo python3 aux-setup --selection aux-selection.json --apply${electio.mode === 'iso' ? ' --check-packages' : ''}`}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
