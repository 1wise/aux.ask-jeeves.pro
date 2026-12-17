/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · RECETARIO DE ARRANQUE EN RED Y COMPILADOR iPXE
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Gestiona las recetas estructuradas de arranque en red (`components.ipxe`)
 *   y chroot. Permite aprobar/retirar recetas del menú compilado y redactar
 *   nuevas recetas iPXE rechazando metacaracteres de shell y saltos de línea.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - scriptumIpxe     (lat. menú compilado)  : contenido compilado `components.ipxe`
 *   - aprobadas        (cast. aprobadas)      : total de recetas iPXE habilitadas
 *   - formularioAbierto(cast. formulario)     : visibilidad del alta de receta
 *   - erroresForma     (lat. errores)         : validaciones fallidas del formulario
 *   - chronosRef       (gr. χρόνος, tiempo)   : temporizador de confirmación de copia
 *   - borrador         (cast. borrador)       : campos de entrada de receta nueva
 * ============================================================================
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Plus } from 'lucide-react';
import type { AuxRecipe } from '../types/aux';
import {
  buildStructuredIpxeRecipe,
  generateComponentsIpxe,
  validateCustomIpxeRecipe,
} from '../lib/ipxe';
import { formatBytes } from '../lib/policy24';
import { copyToClipboard, downloadTextFile } from '../utils/download';

/** Propiedades de la vista RecipesView (contrato público estable). */
interface RecipesViewProps {
  version: string;
  recipes: AuxRecipe[];
  onToggleApproved: (recipeId: string) => void;
  onAddRecipe: (recipe: AuxRecipe) => void;
}

/**
 * Vista de gestión de recetas netboot y compilación en vivo de `components.ipxe`.
 */
export function RecipesView({
  version,
  recipes,
  onToggleApproved,
  onAddRecipe,
}: RecipesViewProps) {
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [menuCopiado, setMenuCopiado] = useState(false);
  const [erroresForma, setErroresForma] = useState<string[]>([]);
  const chronosCopiaRef = useRef<number | null>(null);

  // Campos del borrador de nueva receta iPXE estructurada
  const [identificador, setIdentificador] = useState('');
  const [titulo, setTitulo] = useState('');
  const [familia, setFamilia] = useState('arch');
  const [versionDistro, setVersionDistro] = useState('2026.11');
  const [arquitectura, setArquitectura] = useState('x86_64');
  const [urlKernel, setUrlKernel] = useState('https://geo.mirror.pkgbuild.com/iso/latest/arch/boot/x86_64/vmlinuz-linux');
  const [urlInitrd, setUrlInitrd] = useState('https://geo.mirror.pkgbuild.com/iso/latest/arch/boot/x86_64/initramfs-linux.img');
  const [argumentosKernel, setArgumentosKernel] = useState('initrd=initramfs-linux.img ip=dhcp');
  const [urlProcedimiento, setUrlProcedimiento] = useState('https://wiki.archlinux.org/title/PXE');
  const [notasOperador, setNotasOperador] = useState('');

  useEffect(() => {
    return () => {
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
    };
  }, []);

  /** Compila en tiempo real el archivo `components.ipxe` con las recetas aprobadas. */
  const scriptumIpxe = useMemo(
    () => generateComponentsIpxe(recipes, version),
    [recipes, version],
  );

  const aprobadas = recipes.filter((receta) => receta.method === 'ipxe' && receta.menu_ready).length;

  /** Copia el archivo `components.ipxe` al portapapeles con temporizador seguro. */
  const manejarCopiarMenu = async () => {
    const copiado = await copyToClipboard(scriptumIpxe);
    if (copiado) {
      setMenuCopiado(true);
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
      chronosCopiaRef.current = window.setTimeout(() => {
        setMenuCopiado(false);
        chronosCopiaRef.current = null;
      }, 1800);
    }
  };

  /** Valida e inserta una nueva receta estructurada en el recetario local. */
  const manejarCrearReceta = (evento: React.FormEvent) => {
    evento.preventDefault();
    const borrador = {
      id: identificador,
      title: titulo,
      family: familia,
      release: versionDistro,
      architecture: arquitectura,
      kernelUrl: urlKernel,
      initrdUrl: urlInitrd,
      kernelArgs: argumentosKernel,
      procedureUrl: urlProcedimiento,
      notes: notasOperador,
    };
    const errores = validateCustomIpxeRecipe(borrador);
    if (recipes.some((receta) => receta.id === identificador.trim())) {
      errores.push(`Recipe ID "${identificador.trim()}" already exists.`);
    }
    if (errores.length > 0) {
      setErroresForma(errores);
      return;
    }
    setErroresForma([]);
    const nuevaReceta = buildStructuredIpxeRecipe(borrador);
    onAddRecipe(nuevaReceta);
    void fetch('/api/registry/menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billing_owner: 'service',
        profile: 'local',
        model: 'aux-manual',
        origin: 'aux-manual',
        recipe: {
          id: nuevaReceta.id,
          title: nuevaReceta.title,
          family: nuevaReceta.family,
          release: nuevaReceta.release,
          architecture: nuevaReceta.architecture,
          boot_mode: 'kernel-initrd',
          commands: nuevaReceta.commands || '',
          source_entry_id: '',
        },
      }),
    }).catch(() => {
      // Conserva la receta guardada localmente
    });
    setFormularioAbierto(false);
    setIdentificador('');
    setTitulo('');
    setNotasOperador('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D7DFD8] pb-5">
        <div>
          <p className="text-xs font-medium text-[#53645B]">components.ipxe · Structured Boot Recipes</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17261F]">Netboot Recipes & iPXE Compiler</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#53645B]">
            AUX recipes store structured kernel, initrd, and parameter definitions — never executable shell strings.
            Only approved iPXE entries compile into <code className="font-mono text-xs text-[#17261F]">components.ipxe</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormularioAbierto((abierto) => !abierto)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {formularioAbierto ? 'Close Recipe Form' : 'New Structured Recipe'}
        </button>
      </div>

      {formularioAbierto && (
        <form
          onSubmit={manejarCrearReceta}
          className="rounded-lg border border-[#C6D1C8] bg-white p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#17261F]">Draft Structured iPXE Recipe</h2>
            <p className="mt-1 text-xs text-[#53645B]">
              Shell metacharacters are rejected automatically. Adding a recipe never activates S:8 Login certification.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs font-medium text-[#17261F]">
              Recipe ID
              <input
                type="text"
                value={identificador}
                onChange={(evento) => setIdentificador(evento.target.value)}
                placeholder="aux-arch-netboot-x86_64"
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Title
              <input
                type="text"
                value={titulo}
                onChange={(evento) => setTitulo(evento.target.value)}
                placeholder="AUX · Arch Linux netboot / kernel + initrd"
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Architecture
              <input
                type="text"
                value={arquitectura}
                onChange={(evento) => setArquitectura(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Family
              <input
                type="text"
                value={familia}
                onChange={(evento) => setFamilia(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Release
              <input
                type="text"
                value={versionDistro}
                onChange={(evento) => setVersionDistro(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Kernel Arguments (structured, no shell syntax)
              <input
                type="text"
                value={argumentosKernel}
                onChange={(evento) => setArgumentosKernel(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Kernel URL
              <input
                type="url"
                value={urlKernel}
                onChange={(evento) => setUrlKernel(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Initrd URL
              <input
                type="url"
                value={urlInitrd}
                onChange={(evento) => setUrlInitrd(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Official Procedure URL
              <input
                type="url"
                value={urlProcedimiento}
                onChange={(evento) => setUrlProcedimiento(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F] sm:col-span-2">
              Operator Notes
              <input
                type="text"
                value={notasOperador}
                onChange={(evento) => setNotasOperador(evento.target.value)}
                placeholder="Notes on mirror provenance or hardware caveats"
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-2.5 py-1.5 text-xs text-[#17261F]"
              />
            </label>
          </div>

          {erroresForma.length > 0 && (
            <div role="alert" className="rounded-md border border-[#E5BCB5] bg-[#FFF5F3] p-3 text-xs text-[#8C2D1F]">
              {erroresForma.map((err) => (
                <p key={err}>{err}</p>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-md bg-[#28523D] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3F2E]"
            >
              Add to Recipe Book
            </button>
            <button
              type="button"
              onClick={() => {
                setFormularioAbierto(false);
                setErroresForma([]);
              }}
              className="rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs font-medium text-[#17261F]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Lista de recetas */}
        <div className="space-y-4 lg:col-span-7">
          {recipes.map((receta) => (
            <article key={receta.id} className="rounded-lg border border-[#D7DFD8] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#53645B]">
                    {receta.family} · {receta.release} · <span className="font-mono">{receta.architecture}</span> ·{' '}
                    <span className="font-mono uppercase">{receta.method}</span> · Boot test:{' '}
                    {receta.boot_test}
                  </p>
                  <h2 className="mt-1 text-base font-semibold text-[#17261F]">{receta.title}</h2>
                </div>

                {receta.method === 'ipxe' ? (
                  <button
                    type="button"
                    onClick={() => onToggleApproved(receta.id)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      receta.menu_ready
                        ? 'border-[#28523D] bg-[#28523D] text-white hover:bg-[#1E3F2E]'
                        : 'border-[#C6D1C8] bg-[#FAFBF9] text-[#17261F] hover:border-[#28523D]'
                    }`}
                  >
                    {receta.menu_ready ? 'Approved in components.ipxe' : 'Include in components.ipxe'}
                  </button>
                ) : (
                  <span className="font-mono text-xs text-[#53645B]">Chroot procedure (manual)</span>
                )}
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#394A41]">
                {receta.custom
                  ? receta.notes
                  : receta.method === 'chroot'
                    ? 'Structured chroot procedure using an official stage3 tarball manifest. Requires an already booted Linux environment; does not fabricate checksums or versions.'
                    : 'AUX-reviewed structured netboot recipe backed by official upstream kernel/initrd metadata. HTTP 200 verified; real BIOS/UEFI boot-to-login test (S:8) remains independent.'}
              </p>

              {receta.components && receta.components.length > 0 && (
                <div className="mt-4 overflow-x-auto border-t border-[#E4EAE5] pt-3">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="text-[11px] font-semibold text-[#53645B] uppercase">
                        <th className="py-1.5 pr-3">Component</th>
                        <th className="py-1.5 px-2 text-right">Size</th>
                        <th className="py-1.5 px-2">HTTP</th>
                        <th className="py-1.5 pl-2">SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EE]">
                      {receta.components.map((componente) => (
                        <tr key={componente.filename}>
                          <td className="py-1.5 pr-3 font-mono font-medium text-[#17261F]">{componente.filename}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-[#53645B] tabular-nums whitespace-nowrap">
                            {formatBytes(componente.size_bytes)}
                          </td>
                          <td className="py-1.5 px-2 font-mono text-[#1F6A44] whitespace-nowrap">
                            {componente.http_status}
                          </td>
                          <td className="py-1.5 pl-2 font-mono text-[11px] text-[#53645B]">
                            {componente.sha256 ? `${componente.sha256.slice(0, 16)}…${componente.sha256.slice(-8)}` : 'Upstream unhashed'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {receta.procedure_url && (
                <div className="mt-3 pt-2">
                  <a
                    href={receta.procedure_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#28523D] hover:underline"
                  >
                    Official upstream procedure <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}
            </article>
          ))}
        </div>

        {/* Vista previa compilada de components.ipxe */}
        <div className="lg:col-span-5">
          <section className="sticky top-6 rounded-lg border border-[#D7DFD8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EAE5] pb-3">
              <div>
                <h2 className="text-base font-semibold text-[#17261F]">Compiled components.ipxe</h2>
                <p className="text-xs text-[#53645B] tabular-nums">
                  {aprobadas} approved iPXE {aprobadas === 1 ? 'entry' : 'entries'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={manejarCopiarMenu}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D] whitespace-nowrap shrink-0"
                >
                  {menuCopiado ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                  {menuCopiado ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('components.ipxe', scriptumIpxe)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#28523D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3F2E] whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download
                </button>
              </div>
            </div>

            <pre
              data-testid="components-ipxe-preview"
              className="mt-3 max-h-[480px] overflow-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-3.5 font-mono text-[11px] leading-relaxed text-[#17261F]"
            >
              {scriptumIpxe}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
