/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · BANCO DE SISTEMAS, ASISTENCIA Y REPLICACIÓN (RELEASE)
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Generador seguro de planes de ejecución CLI para los cuatro pilares de
 *   operación avanzada de AUX:
 *   - `aux-enter`   : detección de volúmenes LUKS/LVM y entrada guiada a chroot.
 *   - `aux-observe` : consultas locales `osquery` y banderas HTTPS `osctrl`.
 *   - `aux-assist`  : asistencia consentida en consola VT6 y enlace con foros TEC.
 *   - `aux-release` : presupuesto Matrioshka (<= 24 MB) y replicación por fases.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - tabulaActiva     (lat. pestaña)         : herramienta activa seleccionada
 *   - clavisCopiada    (lat. clave copiada)   : bloque recién copiado al portapapeles
 *   - chronosRef       (gr. χρόνος, tiempo)   : temporizador de confirmación de copia
 *   - citarArgumento   (cast. entrecomillar)  : cita POSIX segura para comandos CLI
 * ============================================================================
 */

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { copyToClipboard } from '../utils/download';

/** Pestañas internas del banco de herramientas de sistemas y lanzamiento. */
type TabulaSistemas = 'enter' | 'observe' | 'assist' | 'release';

/**
 * Cita un parámetro CLI de forma segura para POSIX si contiene espacios o
 * caracteres especiales de shell, evitando inyecciones accidentales al pegar.
 */
function citarArgumentoCli(valor: string): string {
  const limpio = valor.replace(/[\r\n]/g, '').trim();
  if (!limpio) return "''";
  if (/^[a-zA-Z0-9._/:@+-]+$/.test(limpio)) {
    return limpio;
  }
  return `'${limpio.replace(/'/g, "'\"'\"'")}'`;
}

/**
 * Banco interactivo para `aux-enter`, `aux-observe`, `aux-assist` y `aux-release`.
 */
export function SystemsView() {
  const [tabulaActiva, setTabulaActiva] = useState<TabulaSistemas>('enter');
  const [clavisCopiada, setClavisCopiada] = useState<string | null>(null);
  const chronosCopiaRef = useRef<number | null>(null);

  // Parámetros editables para los generadores de comandos CLI
  const [dispositivoRaiz, setDispositivoRaiz] = useState('/dev/nvme0n1p2');
  const [dispositivoEfi, setDispositivoEfi] = useState('/dev/nvme0n1p1');
  const [puntoMontaje, setPuntoMontaje] = useState('/mnt/aux-target');
  const [servidorOsctrl, setServidorOsctrl] = useState('https://osctrl.1-s.es');
  const [entornoOsctrl, setEntornoOsctrl] = useState('aux-workstations');
  const [casoSoporteTec, setCasoSoporteTec] = useState('TEC-2026-0142');
  const [transporteReplica, setTransporteReplica] = useState<'rsync-ssh' | 'ftps'>('rsync-ssh');
  const [destinoReplica, setDestinoReplica] = useState('deploy@aux.1-s.es:/srv/aux');

  useEffect(() => {
    return () => {
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
    };
  }, []);

  /** Copia el bloque de comandos al portapapeles limpiando temporizadores previos. */
  const copiarSecuencia = async (clave: string, comandos: string) => {
    const copiado = await copyToClipboard(comandos);
    if (copiado) {
      setClavisCopiada(clave);
      if (chronosCopiaRef.current !== null) {
        window.clearTimeout(chronosCopiaRef.current);
      }
      chronosCopiaRef.current = window.setTimeout(() => {
        setClavisCopiada(null);
        chronosCopiaRef.current = null;
      }, 1800);
    }
  };

  const comandosEnter = `# 1. Detect block devices, LUKS containers, and LVM volume groups
sudo python3 aux-enter --detect

# 2. Inspect target root and prepare read-safe mount plan
sudo python3 aux-enter --root ${citarArgumentoCli(dispositivoRaiz)} --efi ${citarArgumentoCli(dispositivoEfi)} --target ${citarArgumentoCli(puntoMontaje)} --dry-run

# 3. Mount root, bind /dev /proc /sys, and enter chroot
sudo python3 aux-enter --root ${citarArgumentoCli(dispositivoRaiz)} --efi ${citarArgumentoCli(dispositivoEfi)} --target ${citarArgumentoCli(puntoMontaje)} --apply`;

  const comandosObserve = `# 1. Query local osquery tables (system_info, listening_ports, deb_packages)
python3 aux-observe --local --table system_info --json

# 2. Prepare osctrl HTTPS enrollment flags (secret kept outside public config)
python3 aux-observe --prepare-enroll --server ${citarArgumentoCli(servidorOsctrl)} --env ${citarArgumentoCli(entornoOsctrl)} --output /tmp/osquery.flags

# 3. Check fleet node status against osctrl API
python3 aux-observe --remote --server ${citarArgumentoCli(servidorOsctrl)} --env ${citarArgumentoCli(entornoOsctrl)} --nodes`;

  const comandosAssist = `# 1. Start local VT6 operator assistance menu (consent required)
sudo python3 aux-assist --case ${citarArgumentoCli(casoSoporteTec)} --local-vt6

# 2. Expose Cockpit administration service over local interface
python3 aux-tools --tool cockpit --status

# 3. Launch Rescue dialog console (serial fallback preserved)
python3 aux --console dialog`;

  const comandosRelease = `# 1. Verify extracted source budget (<= 24 MB / 28,000,000 B ceiling) and SHA256SUMS
python3 aux-release --phase inventory --verify-sha256

# 2. Dry-run phased transfer via ${transporteReplica}
python3 aux-release --phase transfer --transport ${transporteReplica} --target ${citarArgumentoCli(destinoReplica)} --dry-run

# 3. Execute verified publication after Bastion checkstatus snapshot
python3 aux-release --phase publish --transport ${transporteReplica} --target ${citarArgumentoCli(destinoReplica)} --apply`;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D7DFD8] pb-5">
        <p className="text-xs font-medium text-[#53645B]">
          aux-enter · aux-observe · aux-assist · aux-release · TEC
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17261F]">
          Systems, Assistance & Release Workbench
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#53645B]">
          Generate verified dry-run and execution plans for disk/LVM chroot entry, osquery/osctrl telemetry, consented
          VT6 support sessions, and phased mirror replication.
        </p>
      </div>

      {/* Selector de subherramienta */}
      <div className="inline-flex flex-wrap gap-1 rounded-md bg-[#EEF2EE] p-1" role="tablist" aria-label="Systems tools">
        {(
          [
            ['enter', 'Systems & Chroot (aux-enter)'],
            ['observe', 'Observability (aux-observe)'],
            ['assist', 'VT6 Assistance & Cockpit'],
            ['release', 'Mirror Replica (aux-release)'],
          ] as const
        ).map(([clave, rotulo]) => (
          <button
            key={clave}
            type="button"
            role="tab"
            aria-selected={tabulaActiva === clave}
            onClick={() => setTabulaActiva(clave)}
            className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tabulaActiva === clave
                ? 'bg-white text-[#17261F] shadow-xs'
                : 'text-[#53645B] hover:text-[#17261F]'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {tabulaActiva === 'enter' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-5">
            <h2 className="text-base font-semibold text-[#17261F]">Guided Chroot & LVM Parameters</h2>
            <p className="text-xs leading-relaxed text-[#53645B]">
              Detects existing Linux roots, encrypted LUKS partitions, and LVM volume groups before mounting
              pseudo-filesystems for bootloader or package repair.
            </p>
            <label className="block text-xs font-medium text-[#17261F]">
              Target Root Block Device
              <input
                type="text"
                value={dispositivoRaiz}
                onChange={(evento) => setDispositivoRaiz(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              EFI System Partition (optional)
              <input
                type="text"
                value={dispositivoEfi}
                onChange={(evento) => setDispositivoEfi(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Mount Target Directory
              <input
                type="text"
                value={puntoMontaje}
                onChange={(evento) => setPuntoMontaje(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
          </div>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17261F]">aux-enter Execution Sequence</h2>
              <button
                type="button"
                onClick={() => copiarSecuencia('enter', comandosEnter)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
              >
                {clavisCopiada === 'enter' ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                {clavisCopiada === 'enter' ? 'Copied' : 'Copy Commands'}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-4 font-mono text-xs leading-relaxed text-[#17261F]">
              {comandosEnter}
            </pre>
            <p className="mt-3 text-xs text-[#53645B]">
              Alpine Linux uses OpenRC rather than systemd; rescue actions inside chroot remain explicit and never
              auto-overwrite bootloaders.
            </p>
          </div>
        </section>
      )}

      {tabulaActiva === 'observe' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-5">
            <h2 className="text-base font-semibold text-[#17261F]">osquery & osctrl Parameters</h2>
            <p className="text-xs leading-relaxed text-[#53645B]">
              Queries local osquery tables and prepares HTTPS enrollment flags for osctrl fleet management. Both
              services are installed and administered separately from AUX.
            </p>
            <label className="block text-xs font-medium text-[#17261F]">
              osctrl HTTPS Endpoint
              <input
                type="url"
                value={servidorOsctrl}
                onChange={(evento) => setServidorOsctrl(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Fleet Environment Name
              <input
                type="text"
                value={entornoOsctrl}
                onChange={(evento) => setEntornoOsctrl(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
          </div>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17261F]">aux-observe CLI Sequence</h2>
              <button
                type="button"
                onClick={() => copiarSecuencia('observe', comandosObserve)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
              >
                {clavisCopiada === 'observe' ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                {clavisCopiada === 'observe' ? 'Copied' : 'Copy Commands'}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-4 font-mono text-xs leading-relaxed text-[#17261F]">
              {comandosObserve}
            </pre>
          </div>
        </section>
      )}

      {tabulaActiva === 'assist' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-5">
            <h2 className="text-base font-semibold text-[#17261F]">Consented Assistance & TEC Forums</h2>
            <p className="text-xs leading-relaxed text-[#53645B]">
              Remote sessions require explicit local operator consent on VT6 or SSH. Serial console fallback remains
              available when full-screen dialog UI is absent.
            </p>
            <label className="block text-xs font-medium text-[#17261F]">
              TEC Support Case Identifier
              <input
                type="text"
                value={casoSoporteTec}
                onChange={(evento) => setCasoSoporteTec(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
            <div className="border-t border-[#E4EAE5] pt-3 text-xs space-y-1.5">
              <p className="font-semibold text-[#17261F]">TEC Moderated Boards (tec.1-s.es)</p>
              <ul className="space-y-1 text-[#53645B]">
                <li>• URL & Mirrors (<code className="font-mono">forum.php?board=urls</code>)</li>
                <li>• Deploy / 12-bit Policy Proposals (<code className="font-mono">forum.php?board=deploy</code>)</li>
                <li>• PXE Recipes & Procedures (<code className="font-mono">forum.php?board=pxe</code>)</li>
              </ul>
            </div>
          </div>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17261F]">aux-assist & Rescue Console Commands</h2>
              <button
                type="button"
                onClick={() => copiarSecuencia('assist', comandosAssist)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
              >
                {clavisCopiada === 'assist' ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                {clavisCopiada === 'assist' ? 'Copied' : 'Copy Commands'}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-4 font-mono text-xs leading-relaxed text-[#17261F]">
              {comandosAssist}
            </pre>
          </div>
        </section>
      )}

      {tabulaActiva === 'release' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 space-y-4 lg:col-span-5">
            <h2 className="text-base font-semibold text-[#17261F]">Phased Replica & Matrioshka Budget</h2>
            <p className="text-xs leading-relaxed text-[#53645B]">
              Verifies extracted sources against the 24 MB source budget (excluding caches and runtime state), validates{' '}
              <code className="font-mono">SHA256SUMS</code>, and syncs via rsync over SSH or FTPS without deleting
              unrelated files.
            </p>
            <label className="block text-xs font-medium text-[#17261F]">
              Transport Protocol
              <select
                value={transporteReplica}
                onChange={(evento) => setTransporteReplica(evento.target.value as 'rsync-ssh' | 'ftps')}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 text-xs text-[#17261F]"
              >
                <option value="rsync-ssh">rsync over SSH (recommended)</option>
                <option value="ftps">FTPS (TLS explicit)</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-[#17261F]">
              Remote Replica Target
              <input
                type="text"
                value={destinoReplica}
                onChange={(evento) => setDestinoReplica(evento.target.value)}
                className="mt-1 w-full rounded-md border border-[#C6D1C8] bg-white px-3 py-2 font-mono text-xs text-[#17261F]"
              />
            </label>
          </div>

          <div className="rounded-lg border border-[#D7DFD8] bg-white p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#17261F]">aux-release Replication Plan</h2>
              <button
                type="button"
                onClick={() => copiarSecuencia('release', comandosRelease)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#C6D1C8] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#17261F] hover:border-[#28523D]"
              >
                {clavisCopiada === 'release' ? <Check className="h-3.5 w-3.5 text-[#1F6A44]" /> : <Copy className="h-3.5 w-3.5" />}
                {clavisCopiada === 'release' ? 'Copied' : 'Copy Commands'}
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-[#DDE4DE] bg-[#F3F5F2] p-4 font-mono text-xs leading-relaxed text-[#17261F]">
              {comandosRelease}
            </pre>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
              <a
                href="https://github.com/1wise/aux.1-s.es/blob/HEAD/docs/OPERATIONS-8.md"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#28523D] hover:underline"
              >
                OPERATIONS-8.md <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href="https://github.com/1wise/aux.1-s.es/blob/HEAD/docs/SCHEMA-8.md"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#28523D] hover:underline"
              >
                SCHEMA-8.md <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <div className="mt-4 flex items-start gap-3.5 rounded-md border border-[#E4EAE5] bg-[#FAFBF9] p-3.5">
              <img
                src="/assets/maria-auxiliadora.jpg"
                alt="María Auxiliadora by Tommaso Andrea Lorenzone (public domain)"
                width={44}
                height={60}
                referrerPolicy="no-referrer"
                className="h-[60px] w-[44px] shrink-0 rounded border border-[#D7DFD8] object-cover"
              />
              <div className="min-w-0 text-xs text-[#53645B]">
                <p className="font-semibold text-[#17261F]">Release Dedication · aux-release</p>
                <p className="mt-0.5 leading-relaxed">
                  <em>María Auxiliadora</em>, Tommaso Andrea Lorenzone (public domain, Wikimedia Commons) — traditional
                  dedication accompanying AUX release notes.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
