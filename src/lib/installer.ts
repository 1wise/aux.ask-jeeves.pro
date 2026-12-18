/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Generador y Validador de Perfiles de Instalación OS
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Valida la identidad del sistema objetivo (`hostname`, `locale`, `timezone`,
 *   usuario no reservado, ruta raíz o SHA-256 de ISO) y genera perfiles nativos
 *   reproducibles sin incrustar contraseñas para:
 *     - Debian (`preseed.cfg` + tasksel)
 *     - Fedora (`installed.ks` + comps)
 *     - Alpine (`apply-alpine.sh` + apk)
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - nomos (griego): cuentas reservadas del sistema y reglas RFC 1123.
 *   - radix (latín): directorio raíz objetivo en despliegues de raíz nueva.
 *   - kryptos (griego): validación estricta de huella SHA-256 de ISO.
 *   - seleccion / perfil / paquetesResueltos (castellano): flujo de generación.
 * ============================================================================
 */

import type { InstallerSelection, SoftwareCatalog } from '../types/aux';

/** Rol operativo opcional instalable junto al perfil base de distribución. */
export interface AuxRoleOption {
  id: string;
  label: string;
  description: string;
  packages: Record<'alpine' | 'debian' | 'fedora', string[]>;
}

/** Catálogo de roles operativos oficiales de AUX (`aux-assist`, Cockpit, rescate, red). */
export const AUX_ROLES: AuxRoleOption[] = [
  {
    id: 'aux-assist',
    label: 'AUX Local Assistance (VT6 & SSH)',
    description: 'Consented remote support session, tmux terminal bridge, and QR code pairing.',
    packages: {
      alpine: ['openssh', 'tmux', 'dialog', 'python3'],
      debian: ['openssh-server', 'openssh-client', 'tmux', 'dialog', 'qrencode', 'python3'],
      fedora: ['openssh-server', 'openssh-clients', 'tmux', 'dialog', 'qrencode', 'python3'],
    },
  },
  {
    id: 'aux-cockpit',
    label: 'Cockpit Web Administration',
    description: 'Local browser management for storage, networking, and packages (Debian/Fedora).',
    packages: {
      alpine: ['curl', 'iproute2', 'ethtool'],
      debian: ['cockpit', 'cockpit-storaged', 'cockpit-networkmanager', 'cockpit-packagekit'],
      fedora: ['cockpit', 'cockpit-storaged', 'cockpit-networkmanager', 'cockpit-packagekit'],
    },
  },
  {
    id: 'aux-rescue',
    label: 'Disk Recovery & Diagnostics',
    description: 'LVM, LUKS encryption, partition tools, SMART/NVMe health, and ddrescue.',
    packages: {
      alpine: ['lvm2', 'cryptsetup', 'parted', 'smartmontools', 'nvme-cli', 'rsync'],
      debian: ['lvm2', 'cryptsetup', 'parted', 'gdisk', 'smartmontools', 'nvme-cli', 'gddrescue', 'testdisk'],
      fedora: ['lvm2', 'cryptsetup', 'parted', 'gdisk', 'smartmontools', 'nvme-cli', 'ddrescue', 'testdisk'],
    },
  },
  {
    id: 'aux-network',
    label: 'Network Diagnostics & Audit',
    description: 'Packet inspection, DNS diagnostics, throughput testing, and link probes.',
    packages: {
      alpine: ['tcpdump', 'nmap', 'iperf3', 'bind-tools', 'ethtool'],
      debian: ['tcpdump', 'nmap', 'iperf3', 'dnsutils', 'ethtool'],
      fedora: ['tcpdump', 'nmap', 'iperf3', 'bind-utils', 'ethtool'],
    },
  },
];

/** Cuentas reservadas del sistema prohibidas como usuario personal (Nomos). */
const NOMOS_USUARIOS_RESERVADOS = new Set([
  'root',
  'bin',
  'daemon',
  'sys',
  'sync',
  'nobody',
  'osquery',
  'aux-ai',
  'aux-catalog',
]);

/** Escapa comillas simples para inclusión segura en scripts POSIX (`/bin/sh`). */
function escaparComillaPosix(cadena: string): string {
  return cadena.replace(/'/g, "'\\''");
}

/**
 * Valida la selección del instalador devolviendo una lista de errores legibles.
 * Una lista vacía confirma que la identidad y los parámetros cumplen RFC 1123,
 * IANA y la política de separación de cuentas de AUX.
 */
export function validateInstallerSelection(seleccion: InstallerSelection): string[] {
  const errores: string[] = [];
  const identidad = seleccion.identity;

  if (identidad.hostname.trim()) {
    const anfitrion = identidad.hostname.trim();
    const anfitrionValido =
      anfitrion.length <= 253 &&
      anfitrion.split('.').every((etiqueta) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(etiqueta));
    if (!anfitrionValido) {
      errores.push('Invalid hostname: use lowercase alphanumeric labels separated by dots (RFC 1123).');
    }
  }

  if (identidad.locale.trim()) {
    if (!/^(?:C|POSIX|[a-z]{2,3}(?:_[A-Z]{2})?)(?:\.(?:UTF-8|utf8))?$/.test(identidad.locale.trim())) {
      errores.push('Invalid locale format (expected e.g. en_US.UTF-8 or es_ES.UTF-8).');
    }
  }

  if (identidad.timezone.trim()) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: identidad.timezone.trim() });
    } catch {
      errores.push('Invalid IANA timezone (expected e.g. Europe/Andorra or UTC).');
    }
  }

  if (identidad.user.trim()) {
    const usuario = identidad.user.trim();
    if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(usuario) || NOMOS_USUARIOS_RESERVADOS.has(usuario)) {
      errores.push(
        `Invalid personal username "${usuario}": must match [a-z_][a-z0-9_-]* and cannot be a reserved system account (root, osquery, aux-ai, etc.).`,
      );
    }
  }

  if (seleccion.mode === 'root') {
    const radixDestino = seleccion.root.trim();
    if (!radixDestino.startsWith('/') || radixDestino === '/') {
      errores.push('New root target must be an absolute directory path distinct from "/".');
    }
  }

  if (seleccion.mode === 'iso') {
    if (!seleccion.iso.trim() || !seleccion.output.trim()) {
      errores.push('ISO customization requires both a verified source ISO path and an output ISO path.');
    }
    if (!/^[a-fA-F0-9]{64}$/.test(seleccion.iso_sha256.trim())) {
      errores.push('ISO SHA-256 digest must be exactly 64 hexadecimal characters.');
    }
  }

  return errores;
}

/**
 * Resuelve la lista deduplicada de paquetes o grupos nativos resultantes de
 * combinar entorno base, grupos seleccionados y roles operativos de AUX.
 */
export function resolveRequestedPackages(
  seleccion: InstallerSelection,
  catalogoSoftware: SoftwareCatalog,
): string[] {
  const conjuntoPaquetes = new Set<string>();

  if (seleccion.distribution === 'fedora') {
    if (seleccion.environment) {
      conjuntoPaquetes.add(`@^${seleccion.environment}`);
    }
    for (const idGrupo of seleccion.groups) {
      conjuntoPaquetes.add(`@${idGrupo}`);
    }
  } else {
    const mapaGrupos = new Map(catalogoSoftware.groups.map((g) => [g.id, g]));
    for (const idGrupo of seleccion.groups) {
      const grupo = mapaGrupos.get(idGrupo);
      if (grupo) {
        for (const paquete of grupo.packages) conjuntoPaquetes.add(paquete);
      }
    }
  }

  for (const idRol of seleccion.roles) {
    const rol = AUX_ROLES.find((r) => r.id === idRol);
    if (rol) {
      for (const paquete of rol.packages[seleccion.distribution]) {
        conjuntoPaquetes.add(paquete);
      }
    }
  }

  return Array.from(conjuntoPaquetes);
}

/**
 * Compila la plantilla oficial de la distribución (`preseed.cfg`,
 * `installed.ks` o `apply-alpine.sh`) inyectando paquetes e identidad validada.
 */
export function generateProfileScript(
  seleccion: InstallerSelection,
  catalogoSoftware: SoftwareCatalog,
  plantillas: Record<'alpine' | 'debian' | 'fedora', string>,
): { filename: string; content: string; packages: string[] } {
  const paquetesResueltos = resolveRequestedPackages(seleccion, catalogoSoftware);
  let perfilTexto = plantillas[seleccion.distribution] || '';
  const identidad = seleccion.identity;
  const anfitrion = identidad.hostname.trim();
  const locale = identidad.locale.trim();
  const zonaHoraria = identidad.timezone.trim();
  const usuario = identidad.user.trim();

  // Caso 1: Fedora Kickstart (installed.ks)
  if (seleccion.distribution === 'fedora') {
    const lineasPaquetes = paquetesResueltos.length > 0 ? paquetesResueltos.join('\n') : 'python3';
    perfilTexto = perfilTexto.replace(/%packages\n[\s\S]*?%end/, `%packages\n@core\n${lineasPaquetes}\n%end`);
    if (!paquetesResueltos.some((p) => p.includes('desktop') || p === '@base-x')) {
      perfilTexto = perfilTexto.replace('xconfig --startxonboot\n', '');
    }
    if (locale) perfilTexto = perfilTexto.replace(/^lang .*$/m, `lang ${locale}`);
    if (zonaHoraria) perfilTexto = perfilTexto.replace(/^timezone .*$/m, `timezone ${zonaHoraria} --utc`);
    if (anfitrion) perfilTexto = perfilTexto.replace(/^(network .*)$/m, `$1 --hostname=${anfitrion}`);
    if (usuario) {
      perfilTexto += `\n# Set the personal password in the installer or with passwd before use.\nuser --name=${usuario} --lock\nfirstboot --enable\n`;
    }
    return { filename: 'installed.ks', content: perfilTexto, packages: paquetesResueltos };
  }

  // Caso 2: Alpine Linux (apply-alpine.sh)
  if (seleccion.distribution === 'alpine') {
    perfilTexto = perfilTexto.replace('__AUX_PACKAGES__', paquetesResueltos.join(' ') || 'alpine-base');
    if (anfitrion || locale || zonaHoraria || usuario) {
      perfilTexto += '\n# Explicit target identity; passwords are configured locally.\n';
      if (anfitrion) perfilTexto += `printf '%s\\n' '${escaparComillaPosix(anfitrion)}' > /etc/hostname\n`;
      if (locale) perfilTexto += `printf '%s\\n' 'export LANG=${escaparComillaPosix(locale)}' > /etc/profile.d/aux-locale.sh\n`;
      if (zonaHoraria) perfilTexto += `ln -snf '/usr/share/zoneinfo/${escaparComillaPosix(zonaHoraria)}' /etc/localtime\n`;
      if (usuario) {
        const usuarioSeguro = escaparComillaPosix(usuario);
        perfilTexto += `id -u '${usuarioSeguro}' >/dev/null 2>&1 || adduser -D -s /bin/ash '${usuarioSeguro}'\n`;
      }
    }
    return { filename: 'apply-alpine.sh', content: perfilTexto, packages: paquetesResueltos };
  }

  // Caso 3: Debian Preseed (preseed.cfg)
  const paquetesDebian = paquetesResueltos.join(' ') || 'linux-image-amd64';
  perfilTexto = perfilTexto
    .replace(/^d-i pkgsel\/include string .*$/m, `d-i pkgsel/include string ${paquetesDebian}`)
    .replace(
      /^tasksel tasksel\/first multiselect .*$/m,
      `tasksel tasksel/first multiselect ${seleccion.groups.join(', ') || 'standard'}`,
    );
  if (locale) {
    perfilTexto = perfilTexto.replace(/^d-i debian-installer\/locale string .*$/m, `d-i debian-installer/locale string ${locale}`);
  }
  if (zonaHoraria) {
    perfilTexto = perfilTexto.replace(/^d-i time\/zone string .*$/m, `d-i time/zone string ${zonaHoraria}`);
  }
  if (anfitrion) {
    perfilTexto += `\nd-i netcfg/get_hostname string ${anfitrion}\nd-i netcfg/hostname string ${anfitrion}\n`;
  }
  if (usuario) {
    perfilTexto += `\nd-i passwd/user-fullname string ${usuario}\nd-i passwd/username string ${usuario}\n# The installer still requests the password interactively.\n`;
  }
  return { filename: 'preseed.cfg', content: perfilTexto, packages: paquetesResueltos };
}
