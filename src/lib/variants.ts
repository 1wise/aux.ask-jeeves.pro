/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Motor Puro de Descubrimiento Universal de Variantes
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Extiende el rastreador oficial AUX para cubrir TODAS las distribuciones,
 *   sistemas BSD/alternativos, herramientas de rescate/diagnóstico, routers,
 *   hipervisores, menús netboot `.ipxe`, Windows y macOS (685+ recursos,
 *   160 familias) y descubrir automáticamente variantes hermanas:
 *     - Analizador de scripts iPXE (`parseIpxeMenuScript`) para las 103+
 *       entradas `boot.netboot.xyz/*.ipxe`, Arch Netboot y SmartOS.
 *     - Derivación inteligente de índices padre (directorios HTTP, canales
 *       SourceForge RSS, APIs de GitHub Releases, páginas de descarga HTML).
 *     - Clasificador por ecosistema (`clasificarCategoriaRecurso`) y orden
 *       rotativo por familia (`intercalarPorFamilia`) para barrer todas las
 *       distros y herramientas desde el primer lote.
 *     - Lista blanca estricta por recurso (`construirAnfitrionesCatalogo`)
 *       cubre espejos oficiales de cada publicador y redirecciones `www.`
 *       sin abrir hosts arbitrarios.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - codex / codices   (lat. entrada/s)      : entradas del catálogo AUX
 *   - morphe            (gr. μορφή, forma)    : variantes y sabores detectados
 *   - archon            (gr. ἄρχων, base)     : arquitectura normalizada
 *   - genus / taxia     (lat./gr. categoría)  : familia y categoría de ecosistema
 *   - radix             (lat. raíz)           : URL índice padre derivable
 *   - custos            (lat. guardián)       : lista blanca estricta por recurso
 *   - kryptos           (gr. κρυπτός, huella) : tabla SHA-256 oficial
 * ============================================================================
 */

import type {
  CatalogEntry,
  DiscoveredVariant,
  DownloadSource,
  VariantKind,
} from '../types/aux';
import {
  buildEffectiveAllowedHosts,
  compareVersionStrings,
  type RawDiscoveredItem,
} from './crawler.ts';

/** Categorías de ecosistema para filtrar y recorrer todas las distros y herramientas. */
export type CategoriaCatalogo =
  | 'all'
  | 'linux-distros'
  | 'rescue-tools'
  | 'bsd-alt'
  | 'servers-routers'
  | 'netboot-menus'
  | 'windows-macos';

/** Extensiones de artefactos descargables o de arranque de interés para AUX. */
const NOMOS_EXTENSIONES_ARTEFACTO = [
  '.iso',
  '.img',
  '.img.gz',
  '.img.xz',
  '.img.zst',
  '.tar.gz',
  '.tar.xz',
  '.tar.zst',
  '.tar.bz2',
  '.tgz',
  '.qcow2',
  '.raw',
  '.raw.xz',
  '.vhd',
  '.vhdx',
  '.vmdk',
  '.efi',
  '.ipxe',
  '.kpxe',
  '.kkpxe',
  '.lkrn',
  '.dsk',
  '.usb',
  '.bin',
  '.zip',
  '.dmg',
  '.wim',
  '.squashfs',
  '.sfs',
  '.rd',
  '.gz',
  '.xz',
  '.bz2',
  '.zst',
];

/** Extensiones explícitamente excluidas para evitar ruido en índices HTML. */
const NOMOS_EXTENSIONES_RUIDO = [
  '.asc',
  '.sig',
  '.gpg',
  '.sign',
  '.torrent',
  '.jigdo',
  '.template',
  '.zsync',
  '.list',
  '.log',
  '.html',
  '.htm',
  '.php',
  '.css',
  '.js',
  '.mjs',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.webp',
  '.woff',
  '.woff2',
  '.ttf',
  '.md',
  '.pdf',
  '.xml',
  '.rss',
  '.json',
];

/**
 * Redirecciones de CDN/espejos oficiales acotadas estrictamente por publicador
 * (aplicadas solo cuando el propio recurso del catálogo ya pertenece a ese publicador).
 */
const CUSTOS_ESPEJOS_POR_PUBLICADOR: Array<{ sufijo: string; extras: string[] }> = [
  { sufijo: 'debian.org', extras: ['*.debian.org', '*.ftp.acc.umu.se', 'saimei.ftp.acc.umu.se', 'laotzu.ftp.acc.umu.se'] },
  { sufijo: 'fedoraproject.org', extras: ['*.fedoraproject.org', 'dl.fedoraproject.org', 'mirrors.kernel.org', '*.fcix.net'] },
  { sufijo: 'github.com', extras: ['api.github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', '*.githubusercontent.com'] },
  { sufijo: 'opensuse.org', extras: ['*.opensuse.org', 'mirrorcache-eu.opensuse.org', 'mirrorcache-us.opensuse.org'] },
  { sufijo: 'sourceforge.net', extras: ['sourceforge.net', '*.sourceforge.net', 'downloads.sourceforge.net', '*.dl.sourceforge.net'] },
  { sufijo: 'ubuntu.com', extras: ['releases.ubuntu.com', 'cdimage.ubuntu.com', 'archive.ubuntu.com', '*.ubuntu.com'] },
  { sufijo: 'alpinelinux.org', extras: ['dl-cdn.alpinelinux.org', 'alpinelinux.org', '*.alpinelinux.org'] },
  { sufijo: 'archlinux.org', extras: ['archlinux.org', 'ipxe.archlinux.org', 'geo.mirror.pkgbuild.com', '*.pkgbuild.com', 'mirrors.kernel.org'] },
  { sufijo: 'gentoo.org', extras: ['distfiles.gentoo.org', '*.gentoo.org'] },
  { sufijo: 'almalinux.org', extras: ['repo.almalinux.org', '*.almalinux.org'] },
  { sufijo: 'rockylinux.org', extras: ['download.rockylinux.org', 'dl.rockylinux.org', '*.rockylinux.org'] },
  { sufijo: 'centos.org', extras: ['mirror.stream.centos.org', 'vault.centos.org', '*.centos.org'] },
  { sufijo: 'netboot.xyz', extras: ['boot.netboot.xyz', 'github.com', 'api.github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'] },
  { sufijo: 'kali.org', extras: ['cdimage.kali.org', 'http.kali.org', '*.kali.org', 'kali.download', '*.kali.download'] },
  { sufijo: 'kali.download', extras: ['kali.download', '*.kali.download', 'cdimage.kali.org'] },
  { sufijo: 'nixos.org', extras: ['channels.nixos.org', 'releases.nixos.org', '*.nixos.org'] },
  { sufijo: 'proxmox.com', extras: ['enterprise.proxmox.com', 'download.proxmox.com', '*.proxmox.com'] },
  { sufijo: 'system-rescue.org', extras: ['www.system-rescue.org', 'fastly-cdn.system-rescue.org', '*.system-rescue.org', '*.systemrescue.org', 'sourceforge.net', '*.dl.sourceforge.net'] },
  { sufijo: 'systemrescue.org', extras: ['*.systemrescue.org', '*.system-rescue.org', 'fastly-cdn.system-rescue.org'] },
  { sufijo: 'kde.org', extras: ['files.kde.org', 'download.kde.org', 'cdn.kde.org', '*.kde.org'] },
  { sufijo: 'manjaro.org', extras: ['download.manjaro.org', '*.manjaro.org'] },
  { sufijo: 'openbsd.org', extras: ['cdn.openbsd.org', '*.openbsd.org'] },
  { sufijo: 'netbsd.org', extras: ['cdn.netbsd.org', '*.netbsd.org'] },
  { sufijo: 'freebsd.org', extras: ['download.freebsd.org', '*.freebsd.org'] },
  { sufijo: 'dragonflybsd.org', extras: ['avalon.dragonflybsd.org', '*.dragonflybsd.org'] },
  { sufijo: 'ghostbsd.org', extras: ['download.ghostbsd.org', '*.ghostbsd.org'] },
  { sufijo: 'openwrt.org', extras: ['downloads.openwrt.org', '*.openwrt.org'] },
  { sufijo: 'voidlinux.org', extras: ['repo-default.voidlinux.org', '*.voidlinux.org'] },
  { sufijo: 'chimera-linux.org', extras: ['repo.chimera-linux.org', '*.chimera-linux.org'] },
  { sufijo: 'slackware.com', extras: ['mirrors.slackware.com', '*.slackware.com'] },
  { sufijo: 'devuan.org', extras: ['files.devuan.org', '*.devuan.org'] },
  { sufijo: 'slitaz.org', extras: ['mirror.slitaz.org', '*.slitaz.org'] },
  { sufijo: 'tinycorelinux.net', extras: ['www.tinycorelinux.net', 'tinycorelinux.net', 'distro.ibiblio.org'] },
  { sufijo: 'ibiblio.org', extras: ['distro.ibiblio.org', '*.ibiblio.org'] },
  { sufijo: 'memtest.org', extras: ['www.memtest.org', 'memtest.org'] },
  { sufijo: 'ventoy.net', extras: ['www.ventoy.net', 'ventoy.net', 'github.com', 'api.github.com'] },
  { sufijo: 'supergrubdisk.org', extras: ['www.supergrubdisk.org', 'supergrubdisk.org', 'sourceforge.net', '*.dl.sourceforge.net'] },
  { sufijo: 'rancher.com', extras: ['releases.rancher.com', '*.rancher.com', 'github.com', 'api.github.com'] },
  { sufijo: 'truenas.com', extras: ['download.truenas.com', '*.truenas.com'] },
  { sufijo: 'kernel.org', extras: ['mirrors.edge.kernel.org', 'mirrors.kernel.org', '*.kernel.org'] },
  { sufijo: 'linuxmint.io', extras: ['pub.linuxmint.io', '*.linuxmint.io'] },
  { sufijo: 'linuxmint.com', extras: ['linuxmint.com', 'www.linuxmint.com', 'pub.linuxmint.io'] },
  { sufijo: 'parrotsec.org', extras: ['parrotsec.org', 'www.parrotsec.org', 'deb.parrot.sh', 'download.parrot.sh'] },
  { sufijo: 'cachyos.org', extras: ['cachyos.org', 'www.cachyos.org', '*.cachyos.org'] },
  { sufijo: 'endeavouros.com', extras: ['endeavouros.com', 'www.endeavouros.com', '*.endeavouros.com'] },
  { sufijo: 'garudalinux.org', extras: ['garudalinux.org', 'www.garudalinux.org', '*.garudalinux.org'] },
  { sufijo: 'mageia.org', extras: ['mageia.org', 'www.mageia.org', '*.mageia.org'] },
  { sufijo: 'xcp-ng.org', extras: ['mirrors.xcp-ng.org', 'updates.xcp-ng.org', '*.xcp-ng.org'] },
  { sufijo: 'oracle.com', extras: ['yum.oracle.com', '*.oracle.com'] },
  { sufijo: 'grml.org', extras: ['download.grml.org', '*.grml.org'] },
  { sufijo: 'dietpi.com', extras: ['dietpi.com', 'www.dietpi.com', '*.dietpi.com'] },
  { sufijo: 'haiku-os.org', extras: ['download.haiku-os.org', '*.haiku-os.org'] },
  { sufijo: 'tails.net', extras: ['tails.net', 'www.tails.net', 'download.tails.net', '*.tails.net'] },
  { sufijo: 'microsoft.com', extras: ['www.microsoft.com', 'learn.microsoft.com', '*.microsoft.com'] },
  { sufijo: 'apple.com', extras: ['www.apple.com', 'support.apple.com', '*.apple.com'] },
  { sufijo: 'kaspersky-labs.com', extras: ['rescuedisk.s.kaspersky-labs.com', '*.kaspersky-labs.com'] },
  { sufijo: 'kaspersky.com', extras: ['www.kaspersky.com', 'rescuedisk.s.kaspersky-labs.com'] },
  { sufijo: 'aux-netboot.workspace-441958.chatgpt.site', extras: ['aux-netboot.workspace-441958.chatgpt.site'] },
  { sufijo: 'foxclone.org', extras: ['www.foxclone.org', 'foxclone.org'] },
  { sufijo: 'mfsbsd.vx.sk', extras: ['mfsbsd.vx.sk'] },
  { sufijo: 'mirror.nju.edu.cn', extras: ['mirror.nju.edu.cn'] },
];

/** Familias clasificadas como herramientas de rescate, particionado, borrado y diagnóstico. */
const FAMILIAS_HERRAMIENTAS = new Set([
  'clonezilla',
  'gparted',
  'systemrescue',
  'rescuezilla',
  'supergrub',
  'super',
  'memtest',
  'memtest86',
  'memtest86plus',
  'ventoy',
  'dban',
  'shredos',
  'foxclone',
  'redo',
  'rescatux',
  'grml',
  'finnix',
  'kaspersky',
  'caine',
  'ubcd',
  'bootrepair',
  'refind',
  'dasharo',
  'edk2',
  'hrmpf',
  'lspci',
  'netinfo',
  'raizo',
  'zeninstall',
  'zfsbootmenu',
  'utils-arm',
  'utils-efi',
  'utils-pcbios-32',
  'utils-pcbios-64',
  'other',
]);

/** Familias clasificadas como sistemas BSD, Unix o alternativos no-Linux. */
const FAMILIAS_BSD_ALT = new Set([
  'freebsd',
  'openbsd',
  'netbsd',
  'dragonflybsd',
  'ghostbsd',
  'bsd',
  'smartos',
  'omnios',
  'openindiana',
  'unix',
  'haiku',
  'freedos',
  'opencore',
]);

/** Familias clasificadas como hipervisores, routers, NAS y plataformas servidor/cloud. */
const FAMILIAS_SERVIDORES_ROUTERS = new Set([
  'proxmox',
  'openwrt',
  'opnsense',
  'pfsense',
  'ipfire',
  'truenas',
  'openmediavault',
  'xcp',
  'harvester',
  'flatcar',
  'talos',
  'kairos',
  'k3os',
  'vyos',
  'qubes',
  'vmware',
  'photon',
  'coreos',
  'rhcos',
  'scos',
]);

/** Familias Windows y macOS. */
const FAMILIAS_WINDOWS_MACOS = new Set(['windows', 'macos']);

/**
 * Clasifica una entrada del catálogo en su categoría de ecosistema para que
 * el usuario pueda explorar o barrer todas las distros, herramientas, BSD,
 * servidores/routers, menús netboot o Windows/macOS.
 */
export function clasificarCategoriaRecurso(codex: CatalogEntry): Exclude<CategoriaCatalogo, 'all'> {
  const familia = (codex.family || '').toLowerCase();
  const url = (codex.original_url || '').toLowerCase();

  if (FAMILIAS_WINDOWS_MACOS.has(familia)) return 'windows-macos';
  if (
    codex.artifact_type === 'menu' ||
    url.includes('boot.netboot.xyz/') ||
    url.endsWith('.ipxe') ||
    familia === 'aux' ||
    familia === 'netboot' ||
    familia === 'netbootxyz' ||
    familia === 'nbxyz' ||
    familia === 'ipxe'
  ) {
    return 'netboot-menus';
  }
  if (FAMILIAS_BSD_ALT.has(familia)) return 'bsd-alt';
  if (FAMILIAS_SERVIDORES_ROUTERS.has(familia)) return 'servers-routers';
  if (FAMILIAS_HERRAMIENTAS.has(familia) || codex.kind === 'tool' || codex.kind === 'rescue') {
    return 'rescue-tools';
  }
  return 'linux-distros';
}

/**
 * Reordena un conjunto de entradas del catálogo mediante reparto rotativo
 * (`round-robin`) por familia para que el listado inicial y los barridos por
 * lotes cubran inmediatamente distribuciones Linux, BSD, herramientas de
 * rescate, hipervisores, routers, menús netboot, Windows y macOS en lugar de
 * procesar 55 entradas de una sola familia seguidas.
 */
export function intercalarPorFamilia(entradas: CatalogEntry[]): CatalogEntry[] {
  if (entradas.length <= 2) return entradas;

  const colasPorFamilia = new Map<string, CatalogEntry[]>();
  for (const codex of entradas) {
    const clave = (codex.family || 'other').toLowerCase();
    const cola = colasPorFamilia.get(clave) || [];
    cola.push(codex);
    colasPorFamilia.set(clave, cola);
  }

  // Prioriza diversidad representativa en la primera pasada (Linux + Tools + BSD + Servers + Win/Mac)
  const familiasPrioritarias = [
    'aux',
    'debian',
    'ubuntu',
    'arch',
    'fedora',
    'alpine',
    'gentoo',
    'kali',
    'rocky',
    'almalinux',
    'centos',
    'opensuse',
    'proxmox',
    'clonezilla',
    'gparted',
    'systemrescue',
    'supergrub',
    'memtest',
    'ventoy',
    'openbsd',
    'netbsd',
    'freebsd',
    'openwrt',
    'void',
    'nixos',
    'windows',
    'macos',
  ];

  const ordenClaves: string[] = [];
  const vistas = new Set<string>();
  for (const fam of familiasPrioritarias) {
    if (colasPorFamilia.has(fam)) {
      ordenClaves.push(fam);
      vistas.add(fam);
    }
  }
  for (const fam of colasPorFamilia.keys()) {
    if (!vistas.has(fam)) ordenClaves.push(fam);
  }

  const resultado: CatalogEntry[] = [];
  let quedanPendientes = true;
  let ronda = 0;

  while (quedanPendientes) {
    quedanPendientes = false;
    for (const fam of ordenClaves) {
      const cola = colasPorFamilia.get(fam)!;
      if (ronda < cola.length) {
        resultado.push(cola[ronda]);
        if (ronda + 1 < cola.length) quedanPendientes = true;
      }
    }
    ronda += 1;
  }

  return resultado;
}

/**
 * Construye la lista blanca estricta de anfitriones permitidos (`custos`)
 * para rastrear una entrada específica de `catalog.json` sin abrir redirecciones
 * arbitrarias a terceros.
 */
export function construirAnfitrionesCatalogo(
  codex: CatalogEntry,
  fuentesDeclaradas: DownloadSource[] = [],
): string[] {
  const permitidos = new Set<string>();

  const registrarHostDeUrl = (urlTexto?: string) => {
    if (!urlTexto) return;
    try {
      const host = new URL(urlTexto).hostname.toLowerCase();
      if (host) {
        permitidos.add(host);
        // Permite redirección benigna entre dominio raíz y variante `www.` del mismo publicador
        if (host.startsWith('www.')) {
          permitidos.add(host.slice(4));
        } else if (host.split('.').length === 2) {
          permitidos.add(`www.${host}`);
        }
      }
    } catch {
      // Ignora URLs vacías o malformadas
    }
  };

  registrarHostDeUrl(codex.original_url);
  registrarHostDeUrl(codex.source_index);

  // Incorpora hosts de fuentes oficiales cuyo dominio ya coincida con el recurso
  const hostsBase = Array.from(permitidos);
  for (const fons of fuentesDeclaradas) {
    const hostsFuente = buildEffectiveAllowedHosts(fons);
    const coincidePorId = fons.id === codex.id || codex.id.startsWith(`${fons.id}-`);
    const coincidePorHost = hostsBase.some((h) => hostsFuente.includes(h));
    if (coincidePorId || coincidePorHost) {
      for (const h of hostsFuente) permitidos.add(h);
    }
  }

  // Agrega redirecciones CDN conocidas únicamente para el publicador ya presente en la entrada
  for (const host of hostsBase) {
    for (const regla of CUSTOS_ESPEJOS_POR_PUBLICADOR) {
      if (host === regla.sufijo || host.endsWith(`.${regla.sufijo}`)) {
        for (const extra of regla.extras) permitidos.add(extra);
      }
    }
  }

  return Array.from(permitidos);
}

/**
 * Determina la mejor URL de índice padre (`radix`) desde la cual descubrir
 * artefactos hermanos y manifiestos `SHA256SUMS` para cualquier distro o herramienta.
 */
export function derivarUrlIndicePadre(codex: CatalogEntry): string | null {
  const analizar = (raw?: string): URL | null => {
    if (!raw || !raw.trim()) return null;
    try {
      const u = new URL(raw.trim());
      return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
    } catch {
      return null;
    }
  };

  const urlOriginal = analizar(codex.original_url);
  const urlIndice = analizar(codex.source_index);

  // 1. Menús iPXE (`boot.netboot.xyz/*.ipxe`, Arch Netboot, SmartOS): analizar el propio script iPXE
  if (urlOriginal && urlOriginal.pathname.toLowerCase().endsWith('.ipxe')) {
    return urlOriginal.toString();
  }

  // 2. Proyectos SourceForge: consultar el canal RSS oficial del proyecto para listar todas las variantes
  if (urlOriginal) {
    const hostOrig = urlOriginal.hostname.toLowerCase();
    const sfProjectMatch =
      hostOrig === 'sourceforge.net'
        ? /^\/projects\/([^/]+)\/files\//i.exec(urlOriginal.pathname)
        : hostOrig === 'downloads.sourceforge.net'
          ? /^\/project\/([^/]+)\//i.exec(urlOriginal.pathname)
          : null;
    if (sfProjectMatch) {
      return `https://sourceforge.net/projects/${sfProjectMatch[1]}/rss`;
    }
  }

  // 3. Si `original_url` ya es un directorio, es directamente el índice más preciso
  if (urlOriginal && urlOriginal.pathname.endsWith('/')) {
    return urlOriginal.toString();
  }

  // 4. Páginas de descarga HTML oficiales (`manifest`, `.html`, `.php`, `/download`)
  if (urlOriginal) {
    const rutaMinus = urlOriginal.pathname.toLowerCase();
    if (
      rutaMinus.endsWith('.html') ||
      rutaMinus.endsWith('.htm') ||
      rutaMinus.endsWith('.php') ||
      rutaMinus.endsWith('/download') ||
      rutaMinus.endsWith('/downloads') ||
      codex.artifact_type === 'manifest' ||
      codex.kind === 'reference'
    ) {
      // Si es una descarga directa en `manifest` (ej. Proxmox `.iso` o OpenWrt `.img.gz`), bajar al padre
      if (!esArtefactoDescargable(rutaMinus.split('/').pop() || '')) {
        return urlOriginal.toString();
      }
    }
  }

  // 5. Si `source_index` apunta a un archivo de índice estructurado o directorio, priorizarlo
  if (urlIndice) {
    const ruta = urlIndice.pathname.toLowerCase();
    if (
      ruta.endsWith('/') ||
      ruta.endsWith('.yaml') ||
      ruta.endsWith('.yml') ||
      ruta.endsWith('.json') ||
      ruta.endsWith('.txt') ||
      ruta.endsWith('.rss') ||
      ruta.includes('/releases')
    ) {
      const ghMatch = /^\/([^/]+)\/([^/]+)\/releases(?:\/latest|\/tag\/[^/]+)?\/?$/i.exec(urlIndice.pathname);
      if (urlIndice.hostname.toLowerCase() === 'github.com' && ghMatch) {
        return `https://api.github.com/repos/${ghMatch[1]}/${ghMatch[2]}/releases/latest`;
      }
      return urlIndice.toString();
    }
  }

  // 6. Enlaces de descarga de GitHub (`github.com/org/repo/releases/download/...`) -> API latest
  if (urlOriginal && urlOriginal.hostname.toLowerCase() === 'github.com') {
    const ghDlMatch = /^\/([^/]+)\/([^/]+)\/releases\/download\//i.exec(urlOriginal.pathname);
    if (ghDlMatch) {
      return `https://api.github.com/repos/${ghDlMatch[1]}/${ghDlMatch[2]}/releases/latest`;
    }
  }

  // 7. Derivar el directorio padre de `original_url` (eliminando el nombre del archivo final)
  if (urlOriginal) {
    const segmentos = urlOriginal.pathname.split('/').filter(Boolean);
    if (segmentos.length >= 1) {
      segmentos.pop();
      const rutaPadre = segmentos.length > 0 ? `/${segmentos.join('/')}/` : '/';
      return `${urlOriginal.origin}${rutaPadre}`;
    }
  }

  return urlIndice ? urlIndice.toString() : null;
}

/**
 * Analiza un script `#!ipxe` (como los 103 menús de `boot.netboot.xyz/*.ipxe`,
 * `archlinux.ipxe` o `smartos.ipxe`) para extraer versiones, sabores, rutas de
 * lanzamiento y componentes netboot (`vmlinuz`, `initrd`, `.efi`, `.iso`,
 * `.squashfs`) declarados por el publicador.
 */
export function parseIpxeMenuScript(textoIpxe: string, urlBase: string): RawDiscoveredItem[] {
  const elementos: RawDiscoveredItem[] = [];
  const vistos = new Set<string>();
  const variables = new Map<string, string>([
    ['live_endpoint', 'https://github.com/netbootxyz'],
    ['os_arch', 'amd64'],
    ['arch', 'x86_64'],
  ]);

  const expandirVariables = (cadena: string): string =>
    cadena.replace(/\$\{([a-zA-Z0-9_]+)\}/g, (orig, nombre) => variables.get(nombre) ?? orig);

  const agregar = (item: RawDiscoveredItem) => {
    const clave = item.original_url.toLowerCase();
    if (!clave || vistos.has(clave)) return;
    vistos.add(clave);
    elementos.push(item);
  };

  for (const lineaCruda of textoIpxe.split(/\r?\n/)) {
    const linea = lineaCruda.trim();
    if (!linea || linea.startsWith('#')) continue;

    // Captura definiciones `set clave valor` (solo si el valor es literal sin variables sin resolver)
    const setMatch = /^set\s+([a-zA-Z0-9_]+)\s+(.+)$/i.exec(linea);
    if (setMatch) {
      const clave = setMatch[1];
      const valor = expandirVariables(setMatch[2].trim().replace(/\s*\|\|.*$/, ''));
      if (valor && !valor.includes('${')) {
        variables.set(clave, valor);
      }
      continue;
    }

    // Captura rutas de release squash/asset en `item /repo/releases/download/tag/ ${space} Label`
    const itemReleaseMatch =
      /(?:^|&&\s*)item\s+(?:--[^\s]+\s+\S+\s+)?(\/[a-z0-9._-]+\/releases\/download\/[^\s]+)\s+(.+)$/i.exec(
        linea,
      );
    if (itemReleaseMatch) {
      const rutaRel = itemReleaseMatch[1].trim();
      const etiqueta = itemReleaseMatch[2]
        .replace(/\$\{space\}/gi, ' ')
        .replace(/\$\{os\}/gi, variables.get('os') || '')
        .replace(/\s*\|\|.*$/, '')
        .trim();
      const archCond = /iseq\s+\$\{(?:os_)?arch\}\s+([a-z0-9_]+)/i.exec(linea)?.[1];
      const baseEndpoint = variables.get('live_endpoint') || 'https://github.com/netbootxyz';
      const urlCompleta = `${baseEndpoint.replace(/\/$/, '')}${rutaRel.replace(/\/$/, '')}/filesystem.squashfs`;
      const tagSegmento = rutaRel.split('/').filter(Boolean).pop() || 'release';
      const nombreLimpio = `${etiqueta.toLowerCase().replace(/[^a-z0-9.+-]+/g, '-').replace(/^-|-$/g, '') || tagSegmento}.squashfs`;

      agregar({
        filename: nombreLimpio,
        original_url: urlCompleta,
        release: detectarVersionDeNombre(`${tagSegmento} ${etiqueta}`, tagSegmento),
        architecture: archCond ? detectarArquitectura(archCond) : undefined,
      });
      continue;
    }

    // Captura URLs HTTP(S) explícitas o ya resueltas en `kernel`, `initrd`, `sanboot`, `imgfetch`, `shim`, `chain`
    const lineaExpandida = expandirVariables(linea);
    const urlsEnLinea = lineaExpandida.match(/https?:\/\/[^\s"'<>|`]+/gi) || [];
    for (const urlRaw of urlsEnLinea) {
      if (urlRaw.includes('${')) continue;
      try {
        const u = new URL(urlRaw);
        const segmento = u.pathname.split('/').filter(Boolean).pop() || '';
        if (!segmento || segmento.endsWith('.ipxe')) continue;
        if (esArtefactoDescargable(segmento)) {
          agregar({
            filename: segmento,
            original_url: u.toString(),
            release: detectarVersionDeNombre(u.pathname, ''),
            architecture: detectarArquitectura(u.pathname),
          });
        }
      } catch {
        continue;
      }
    }

    // Captura componentes netboot simbólicos declarados (`kernel .../linux`, `initrd .../initrd.gz`, `shim .../bootnetx64.efi`)
    const compMatch = /\b(kernel|initrd|shim)\s+([^\s]+)/i.exec(linea);
    if (compMatch) {
      const rutaComp = compMatch[2].replace(/\$\{[^}]+\}/g, '').replace(/^\/+/, '');
      const archivo = rutaComp.split('/').pop() || '';
      if (archivo && esArtefactoDescargable(archivo)) {
        const archCond = /iseq\s+\$\{(?:os_)?arch\}\s+([a-z0-9_]+)/i.exec(linea)?.[1];
        agregar({
          filename: archivo,
          original_url: `${urlBase}#component-${archivo}`,
          release: variables.get('version') || 'netboot',
          architecture: archCond ? detectarArquitectura(archCond) : detectarArquitectura(archivo),
        });
      }
    }
  }

  return elementos;
}

/**
 * Comprueba si un nombre de archivo encontrado en un índice upstream corresponde
 * a un artefacto descargable, componente de arranque o manifiesto SHA-256.
 */
export function esArtefactoDescargable(nombreArchivo: string): boolean {
  const limpio = nombreArchivo.trim();
  if (!limpio || limpio === '.' || limpio === '..' || limpio.endsWith('/')) return false;
  const minusculas = limpio.toLowerCase();

  // Manifiestos oficiales de sumas SHA-256
  if (
    minusculas === 'sha256sums' ||
    minusculas === 'sha256sum' ||
    minusculas === 'sha256sums.txt' ||
    minusculas === 'sha256' ||
    minusculas === 'checksum' ||
    minusculas === 'checksums' ||
    minusculas.endsWith('.sha256') ||
    minusculas.endsWith('.sha256sum') ||
    minusculas.endsWith('-checksum')
  ) {
    return true;
  }

  // Excluir archivos auxiliares de ruido (firmas, páginas, imágenes, torrents)
  if (NOMOS_EXTENSIONES_RUIDO.some((ext) => minusculas.endsWith(ext))) {
    return false;
  }

  // Componentes netboot / BSD frecuentes sin extensión estándar
  if (
    /^(vmlinuz|linux|bzimage|initrd|initramfs|rootfs|kernel|pxelinux|ipxe|undionly|snponly|bootnet|bsd\.rd|bsd\.mp|bsd$)/i.test(
      minusculas,
    )
  ) {
    return true;
  }

  return NOMOS_EXTENSIONES_ARTEFACTO.some((ext) => minusculas.endsWith(ext));
}

/**
 * Normaliza la arquitectura (`archon`) detectada en un nombre de archivo o ruta.
 */
export function detectarArquitectura(texto: string, respaldo = 'x86_64'): string {
  const t = texto.toLowerCase();
  if (/(?:^|[-_./\s])(x86_64|amd64|x64)(?:[-_./\s]|$)/.test(t)) return 'x86_64';
  if (/(?:^|[-_./\s])(aarch64|arm64)(?:[-_./\s]|$)/.test(t)) return 'aarch64';
  if (/(?:^|[-_./\s])(i386|i586|i686|x86|32bit)(?:[-_./\s]|$)/.test(t)) return 'i386';
  if (/(?:^|[-_./\s])(armv7|armv7l|armhf|armel)(?:[-_./\s]|$)/.test(t)) return 'armv7';
  if (/(?:^|[-_./\s])(riscv64)(?:[-_./\s]|$)/.test(t)) return 'riscv64';
  if (/(?:^|[-_./\s])(ppc64le|ppc64el)(?:[-_./\s]|$)/.test(t)) return 'ppc64le';
  if (/(?:^|[-_./\s])(s390x)(?:[-_./\s]|$)/.test(t)) return 's390x';
  if (/(?:^|[-_./\s])(loong64|loongarch64)(?:[-_./\s]|$)/.test(t)) return 'loong64';
  if (/(?:^|[-_./\s])(universal|multi|multiarch|all)(?:[-_./\s]|$)/.test(t)) return 'multi';
  return normalizarArquitectura(respaldo);
}

/** Uniforma alias de arquitectura entre `catalog.json` (ej. `amd64` vs `x86_64`). */
function normalizarArquitectura(arq: string): string {
  const limpia = (arq || 'x86_64').trim().toLowerCase();
  if (limpia === 'amd64' || limpia === 'x64') return 'x86_64';
  if (limpia === 'arm64') return 'aarch64';
  return limpia || 'x86_64';
}

/**
 * Detecta la edición o sabor (`morphe`) de un artefacto a partir de su nombre.
 */
export function detectarEdicion(texto: string): string {
  const t = texto.toLowerCase();
  const ediciones: Array<[RegExp, string]> = [
    [/\bnetinst\b|[-_]netinst[-_.]/, 'netinst'],
    [/\bnetboot\b|[-_]netboot[-_.]/, 'netboot'],
    [/\bworkstation\b|[-_]workstation[-_.]/, 'workstation'],
    [/\bdesktop\b|[-_]desktop[-_.]/, 'desktop'],
    [/\bserver\b|[-_]server[-_.]/, 'server'],
    [/\bminimal\b|[-_]minimal[-_.]/, 'minimal'],
    [/\bstandard\b|[-_]standard[-_.]/, 'standard'],
    [/\bextended\b|[-_]extended[-_.]/, 'extended'],
    [/\bvirt\b|[-_]virt[-_.]/, 'virt'],
    [/\bxen\b|[-_]xen[-_.]/, 'xen'],
    [/\beverything\b|[-_]everything[-_.]/, 'everything'],
    [/\bcloud\b|[-_]cloud[-_.]/, 'cloud'],
    [/\bstage3\b|[-_]stage3[-_.]/, 'stage3'],
    [/\brescue\b|[-_]rescue[-_.]/, 'rescue'],
    [/\bkde\b|[-_]kde[-_.]/, 'kde'],
    [/\bgnome\b|[-_]gnome[-_.]/, 'gnome'],
    [/\bxfce\b|[-_]xfce[-_.]/, 'xfce'],
    [/\bcinnamon\b|[-_]cinnamon[-_.]/, 'cinnamon'],
    [/\bmate\b|[-_]mate[-_.]/, 'mate'],
    [/\bmusl\b|[-_]musl[-_.]/, 'musl'],
    [/\bglibc\b|[-_]glibc[-_.]/, 'glibc'],
    [/\btesting\b|[-_]testing[-_.]/, 'testing'],
    [/\bstable\b|[-_]stable[-_.]/, 'stable'],
    [/\blive\b|[-_]live[-_.]/, 'live'],
    [/\bdvd-?1?\b|[-_]dvd[-_.]/, 'dvd'],
    [/\bboot\b|[-_]boot[-_.]/, 'boot'],
  ];
  for (const [patron, etiqueta] of ediciones) {
    if (patron.test(t)) return etiqueta;
  }
  return 'standard';
}

/**
 * Extrae una cadena de versión numérica o fechada desde el nombre del artefacto.
 */
export function detectarVersionDeNombre(texto: string, respaldo = 'latest'): string {
  // Fechas ISO/compactas (ej. 2026.11.01, 20261122T170107Z, 2026-11-28)
  const fechaMatch = /(20\d{2}[.-]\d{2}[.-]\d{2}|20\d{6}T\d{6}Z|20\d{6})/.exec(texto);
  if (fechaMatch) return fechaMatch[1];

  // Versiones semánticas o de lanzamiento (ej. 13.7.0, 3.24.4, 24.04.2, 45-1.2, 8.0.1-beta.9)
  const semverMatch =
    /(?:^|[-_/v\s])(\d{1,4}\.\d{1,3}(?:\.\d{1,3})?(?:-(?:rc|alpha|beta|pre|dev)\d*(?:\.\d+)?|-\d+(?:\.\d+)?)?)(?:[-_.\s]|$)/i.exec(
      texto,
    );
  if (semverMatch) return semverMatch[1];

  // Versiones enteras (ej. Fedora-45, Debian-13)
  const enteraMatch = /(?:^|[-_\s])(4\d|3\d|2\d|1\d)(?:[-_.\s]|$)/.exec(texto);
  if (enteraMatch) return enteraMatch[1];

  return respaldo || 'latest';
}

/** Determina el tipo de artefacto AUX a partir de la extensión del archivo. */
export function detectarTipoArtefacto(nombreArchivo: string): string {
  const m = nombreArchivo.toLowerCase();
  if (m.endsWith('.iso')) return 'iso';
  if (
    m.endsWith('.efi') ||
    m.endsWith('.ipxe') ||
    m.endsWith('.kpxe') ||
    m.endsWith('.lkrn') ||
    m.endsWith('.squashfs') ||
    m.endsWith('.rd')
  ) {
    return 'netboot';
  }
  if (/^(vmlinuz|linux|bzimage|initrd|initramfs|bootnet|bsd)/.test(m)) return 'netboot';
  if (m.endsWith('.img') || m.endsWith('.img.gz') || m.endsWith('.img.xz') || m.endsWith('.raw') || m.endsWith('.qcow2')) {
    return 'img';
  }
  if (m.endsWith('.tar.gz') || m.endsWith('.tar.xz') || m.endsWith('.tar.zst') || m.endsWith('.tgz') || m.endsWith('.zip')) {
    return 'archive';
  }
  if (m.includes('sha256') || m.includes('checksum')) return 'checksum';
  return 'artifact';
}

/** Prioridad de ordenación de variantes descubiertas para mostrar primero las más valiosas. */
const TAXIS_PRIORIDAD_VARIANTE: Record<VariantKind, number> = {
  'newer-release': 1,
  'arch-variant': 2,
  'edition-variant': 3,
  'netboot-component': 4,
  'sibling-artifact': 5,
  'checksum-manifest': 6,
};

/**
 * Clasifica y depura los elementos descubiertos en el índice padre de un
 * recurso del catálogo, identificando variantes de arquitectura, edición,
 * nuevas versiones, componentes netboot y manifiestos SHA-256.
 */
export function descubrirVariantesDeIndice(
  codexPadre: CatalogEntry,
  elementosBrutos: RawDiscoveredItem[],
  urlsCatalogoConocidas: Set<string>,
  nombresCatalogoConocidos: Set<string>,
  tablaKryptos: Map<string, string>,
  urlIndice: string,
  limiteVariantes = 28,
): DiscoveredVariant[] {
  const urlPadreNormalizada = codexPadre.original_url.trim();
  const arqPadre = normalizarArquitectura(codexPadre.architecture);
  const edicionPadre = detectarEdicion(`${codexPadre.id} ${codexPadre.name} ${codexPadre.original_url}`);
  const versionPadre = codexPadre.release || detectarVersionDeNombre(codexPadre.original_url, '');

  const vistos = new Set<string>();
  const variantes: DiscoveredVariant[] = [];

  for (const elemento of elementosBrutos) {
    const nombreArchivo = (elemento.filename || '').trim();
    if (!esArtefactoDescargable(nombreArchivo)) continue;

    const urlNormalizada = elemento.original_url.trim();
    if (!urlNormalizada || urlNormalizada === urlPadreNormalizada || vistos.has(urlNormalizada)) {
      continue;
    }
    vistos.add(urlNormalizada);

    const tipoArtefacto = detectarTipoArtefacto(nombreArchivo);
    // A filename such as rescue-i386.iso outranks the directory of the seed ISO.
    const arquitectura = detectarArquitectura(nombreArchivo,
      detectarArquitectura(elemento.architecture||'', detectarArquitectura(elemento.original_url,arqPadre)))
    const edicion = detectarEdicion(nombreArchivo);
    const version = elemento.release || detectarVersionDeNombre(nombreArchivo, versionPadre || 'latest');
    const huellaSha256 = elemento.sha256 || tablaKryptos.get(nombreArchivo) || null;

    let claseVariante: VariantKind = 'sibling-artifact';
    if (tipoArtefacto === 'checksum') {
      claseVariante = 'checksum-manifest';
    } else if (tipoArtefacto === 'netboot') {
      claseVariante = 'netboot-component';
    } else if (
      version &&
      versionPadre &&
      /\d/.test(version) &&
      /\d/.test(versionPadre) &&
      compareVersionStrings(version, versionPadre) > 0
    ) {
      claseVariante = 'newer-release';
    } else if (arquitectura !== arqPadre) {
      claseVariante = 'arch-variant';
    } else if (edicion !== edicionPadre) {
      claseVariante = 'edition-variant';
    }

    // The same basename can occur under different release and architecture paths.
    const yaEnCatalogo = urlsCatalogoConocidas.has(urlNormalizada);

    const idSlug = `${codexPadre.family}-${nombreArchivo}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);

    variantes.push({
      id: idSlug || `${codexPadre.id}-var-${variantes.length + 1}`,
      parent_entry_id: codexPadre.id,
      filename: nombreArchivo,
      original_url: elemento.original_url,
      source_index: urlIndice,
      kind: claseVariante,
      architecture: arquitectura,
      edition: edicion,
      release: version,
      artifact_type: tipoArtefacto,
      sha256: huellaSha256,
      size_bytes: elemento.size_bytes ?? null,
      already_in_catalog: yaEnCatalogo,
    });
  }

  variantes.sort((a, b) => {
    if (a.already_in_catalog !== b.already_in_catalog) {
      return a.already_in_catalog ? 1 : -1;
    }
    const prioDiff = TAXIS_PRIORIDAD_VARIANTE[a.kind] - TAXIS_PRIORIDAD_VARIANTE[b.kind];
    if (prioDiff !== 0) return prioDiff;
    return compareVersionStrings(b.release, a.release) || a.filename.localeCompare(b.filename);
  });

  return variantes.slice(0, limiteVariantes);
}

/**
 * Convierte de forma determinista una variante descubierta en una entrada
 * completa `CatalogEntry` (esquema `aux-catalog-v8`) lista para incorporarse
 * al catálogo vivo y exportarse en `catalog.json`.
 */
export function construirEntradaCatalogoDesdeVariante(
  codexPadre: CatalogEntry,
  variante: DiscoveredVariant,
  idsExistentes: Set<string>,
): CatalogEntry {
  let idFinal = variante.id;
  let sufijo = 2;
  while (idsExistentes.has(idFinal)) {
    idFinal = `${variante.id.slice(0, 58)}-${sufijo}`;
    sufijo += 1;
  }

  const esPesado =
    (variante.size_bytes !== null && variante.size_bytes > 1_200_000_000) ||
    variante.edition === 'dvd' ||
    variante.edition === 'everything' ||
    variante.edition === 'desktop' ||
    variante.edition === 'workstation';

  const marcaAhora = new Date().toISOString();
  const verificadoHttp = variante.http_verified === true;

  return {
    id: idFinal,
    parent_entry_id: codexPadre.parent_entry_id || codexPadre.id,
    name: `${codexPadre.family} ${variante.edition} (${variante.architecture}) — ${variante.filename}`,
    family: codexPadre.family,
    release: variante.release || codexPadre.release || 'latest',
    architecture: variante.architecture || codexPadre.architecture,
    kind: variante.kind === 'netboot-component' ? 'netboot' : codexPadre.kind || 'install',
    download_class: esPesado ? 'heavy' : 'light',
    artifact_type: variante.artifact_type || 'iso',
    original_url: variante.original_url,
    source_index: variante.source_index || codexPadre.source_index,
    sha256: variante.sha256 || '',
    checksum_source: variante.sha256 ? variante.source_index : '',
    size_bytes: variante.size_bytes || 0,
    priority: '0',
    policy: codexPadre.policy || 'E15',
    availability: verificadoHttp ? 4 : 0,
    state: 0,
    known_mask: verificadoHttp ? 1 << 18 : 0,
    identity: `discovered-${idFinal}`,
    has_recipe: false,
    audit: {
      status: verificadoHttp ? 'reachable' : 'not-checked',
      verified: verificadoHttp,
      http_status: variante.http_status ?? null,
      checked_at: marcaAhora,
      integrity: variante.sha256 ? 'official-sha256-discovered' : 'unverified',
      boot_test: 'not-tested',
    },
  };
}
