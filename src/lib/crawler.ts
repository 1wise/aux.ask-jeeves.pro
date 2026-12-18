/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Motor Puro del Rastreador de Fuentes y Guardián SSRF
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Implementa la lógica pura (sin E/S de red) del rastreador AUX 8.0.1:
 *   1. Guardián SSRF (custos): validación estricta de esquemas, puertos,
 *      IPs reservadas/privadas (IPv4, IPv6 e IPv4-mapeadas en decimal o hex)
 *      y listas blancas de anfitriones (`allowed_hosts` + espejos declarados).
 *   2. Adaptadores léxicos (logos/lexis) para los 12 formatos oficiales:
 *      HTML, HTML-walk, Gentoo latest, Alpine YAML, Fedora JSON, Arch JSON,
 *      GitHub Releases JSON, SourceForge RSS, índices SHA256SUMS y Metalink.
 *   3. Motor de emparejamiento de artefactos contra las 71 ranuras regex
 *      con traducción segura de grupos nombrados Python `(?P<nombre>...)`.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - nomos (griego): normas y sufijos públicos de confianza.
 *   - custos (latín): guardianes de seguridad y validación SSRF.
 *   - logos / lexis (griego): expresiones regulares y analizadores sintácticos.
 *   - kryptos (griego): mapas y huellas criptográficas SHA-256.
 *   - radix / fons / nexus (latín): URL base, fuente y enlaces descubiertos.
 *   - ranura / artefacto / version (castellano): entidades de resolución.
 * ============================================================================
 */

import type { DownloadSlot, DownloadSource, ResolvedArtifact } from '../types/aux';

/**
 * Sufijos de publicadores oficiales de confianza alineados con
 * `auxlib/catalog_audit.py` (AUX 8.0.1-beta.9). Se emplean como respaldo
 * cuando una sonda candidata no especifica una fuente con `allowed_hosts`.
 */
export const TRUSTED_SUFFIXES = [
  'debian.org',
  'fedoraproject.org',
  'alpinelinux.org',
  'gentoo.org',
  'ubuntu.com',
  'kernel.org',
  'archlinux.org',
  'pkgbuild.com',
  'netboot.xyz',
  'github.com',
  'githubusercontent.com',
  'centos.org',
  'almalinux.org',
  'rockylinux.org',
  'opensuse.org',
  'sourceforge.net',
  'ibiblio.org',
  'memtest.org',
  'supergrubdisk.org',
  'system-rescue.org',
  'systemrescue.org',
  'kali.org',
  'kali.download',
  'clonezilla.org',
  'gparted.org',
  'proxmox.com',
  'nixos.org',
  'slitaz.org',
  'devuan.org',
  'kaspersky-labs.com',
  'ftp.acc.umu.se',
  'mm.fcix.net',
  'mirrorservice.org',
  'cov.ukservers.com',
  'ipacct.com',
  'aux-netboot.workspace-441958.chatgpt.site',
  'foxclone.org',
  'xcp-ng.org',
  'chimera-linux.org',
  'dragonflybsd.org',
  'ghostbsd.org',
  'openwrt.org',
  'freebsd.org',
  'openbsd.org',
  'netbsd.org',
  'dietpi.com',
  'linuxmint.io',
  'mfsbsd.vx.sk',
  'mirror.nju.edu.cn',
] as const;

/** Puertos HTTP/HTTPS públicos permitidos por la normativa de auditoría AUX. */
const NOMOS_PUERTOS_PUBLICOS = new Set(['', '80', '443']);

/** Expresión para validar una huella criptográfica SHA-256 exacta (64 hex). */
const LOGOS_KRYPTOS_SHA256 = /^[a-fA-F0-9]{64}$/;

/**
 * Decodifica de forma segura un segmento URI sin lanzar excepciones ante
 * secuencias de porcentaje literales o malformadas en servidores externos.
 */
function decodificarSegmentoSeguro(segmento: string): string {
  try {
    return decodeURIComponent(segmento);
  } catch {
    return segmento;
  }
}

/**
 * Convierte un patrón regex estilo Python (con grupos nombrados `(?P<nombre>...)`
 * y opcionalmente bandera inicial `(?i)`) en un `RegExp` JavaScript anclado
 * de principio a fin y sin distinción de mayúsculas.
 */
export function pythonRegexToJs(patronPython: string): RegExp {
  const patronSinBandera = patronPython.trim().replace(/^\(\?i\)/, '');
  const logosJs = patronSinBandera.replace(/\(\?P<([a-zA-Z0-9_]+)>/g, '(?<$1>');
  try {
    return new RegExp(`^(?:${logosJs})$`, 'i');
  } catch (errorCompilacion) {
    const detalle = errorCompilacion instanceof Error ? errorCompilacion.message : String(errorCompilacion);
    throw new Error(`Invalid slot regular expression "${patronPython}": ${detalle}`);
  }
}

/**
 * Combina la lista blanca `allowed_hosts` de una fuente con los orígenes de
 * redirección de espejos declarados (`mirror_redirect_origins`), normalizando
 * todos los anfitriones en minúsculas y sin duplicados.
 */
export function buildEffectiveAllowedHosts(fons: DownloadSource): string[] {
  const anfitriones = new Set<string>();
  for (const regla of fons.allowed_hosts || []) {
    const limpia = regla.toLowerCase().trim();
    if (limpia) anfitriones.add(limpia);
  }
  for (const origenEspejo of fons.mirror_redirect_origins || []) {
    const crudo = origenEspejo.trim();
    if (!crudo) continue;
    try {
      const host = crudo.includes('://') ? new URL(crudo).hostname : crudo;
      if (host) anfitriones.add(host.toLowerCase());
    } catch {
      anfitriones.add(crudo.toLowerCase());
    }
  }
  return Array.from(anfitriones);
}

/**
 * Comprueba si un nombre de anfitrión (`hostname`) satisface alguna regla
 * de lista blanca exacta o comodín (`*.dominio.tld`).
 */
export function isHostAllowed(anfitrion: string, anfitrionesPermitidos: string[]): boolean {
  const hostNormalizado = anfitrion.toLowerCase().trim();
  if (!hostNormalizado) return false;
  for (const regla of anfitrionesPermitidos) {
    const reglaLimpia = regla.toLowerCase().trim();
    if (!reglaLimpia) continue;
    if (reglaLimpia.startsWith('*.')) {
      const sufijo = reglaLimpia.slice(1); // Conserva el punto inicial: ".dominio.tld"
      if (hostNormalizado.endsWith(sufijo) && hostNormalizado.length > sufijo.length) {
        return true;
      }
    } else if (hostNormalizado === reglaLimpia) {
      return true;
    }
  }
  return false;
}

/**
 * Comprueba si un anfitrión pertenece a alguno de los sufijos oficiales de
 * confianza definidos en `TRUSTED_SUFFIXES`.
 */
export function isTrustedSuffix(anfitrion: string): boolean {
  const hostNormalizado = anfitrion.toLowerCase().trim();
  return TRUSTED_SUFFIXES.some((sufijo) => hostNormalizado === sufijo || hostNormalizado.endsWith(`.${sufijo}`));
}

/**
 * Guardián SSRF de direcciones IP (`custos`).
 * Devuelve `true` para toda dirección privada, bucle local, enlace local,
 * CGNAT, multicast, documentación RFC 5737, pruebas RFC 2544 o IPv6 no pública
 * (incluyendo variantes IPv4-mapeadas tanto decimales como hexadecimales).
 */
export function isPrivateOrReservedIp(direccionIp: string): boolean {
  const limpia = direccionIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!limpia) return true;

  // 1. Direcciones IPv4 mapeadas dentro de IPv6 en notación decimal (::ffff:127.0.0.1)
  if (limpia.startsWith('::ffff:')) {
    const cola = limpia.slice(7);
    if (cola.includes('.')) {
      return isPrivateOrReservedIp(cola);
    }
    // Notación hexadecimal de 2 hextetos (ej. ::ffff:7f00:1 -> 127.0.0.1)
    const hextetos = cola.split(':');
    if (hextetos.length === 2 && hextetos.every((h) => /^[0-9a-f]{1,4}$/.test(h))) {
      const alto = parseInt(hextetos[0], 16);
      const bajo = parseInt(hextetos[1], 16);
      const ipv4Convertida = `${(alto >> 8) & 0xff}.${alto & 0xff}.${(bajo >> 8) & 0xff}.${bajo & 0xff}`;
      return isPrivateOrReservedIp(ipv4Convertida);
    }
    return true;
  }

  // 2. Comprobaciones para IPv6 nativo
  if (limpia.includes(':')) {
    const sinZona = limpia.split('%')[0];
    // Bucle local (::1 o forma expandida 0:0:0:0:0:0:0:1) y dirección sin especificar (::)
    if (
      sinZona === '::1' ||
      sinZona === '::' ||
      /^(0+:){7}0*1$/.test(sinZona) ||
      /^(0+:){7}0+$/.test(sinZona)
    ) {
      return true;
    }
    const primerHexteto = sinZona.split(':')[0] || '';
    if (primerHexteto.startsWith('fc') || primerHexteto.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(primerHexteto)) return true; // Enlace local fe80::/10
    if (primerHexteto.startsWith('ff')) return true; // Multicast ff00::/8
    if (sinZona.startsWith('2001:db8:')) return true; // Documentación RFC 3849
    return false;
  }

  // 3. Comprobaciones estrictas para IPv4 decimal punteado
  const octetos = limpia.split('.').map((parte) => Number(parte));
  if (octetos.length !== 4 || octetos.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = octetos;
  if (a === 0 || a === 10 || a === 127) return true; // Red local / RFC 1918 / Loopback
  if (a === 169 && b === 254) return true; // Enlace local / Metadatos cloud (169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC 6598
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Pruebas de rendimiento RFC 2544
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast y reservado (224.0.0.0/4+)
  return false;
}

/**
 * Guardián principal de URLs públicas de rastreo (`custos`).
 * Valida sintaxis, esquema HTTP/HTTPS, ausencia de credenciales embebidas,
 * puertos estándar (80/443), exclusión de IPs literales/anfitriones internos
 * y cumplimiento estricto de `allowedHosts` (o `TRUSTED_SUFFIXES` si no se
 * suministra lista blanca específica de fuente).
 */
export function validatePublicCrawlUrl(urlCruda: string, anfitrionesPermitidos?: string[]): URL {
  let urlAnalizada: URL;
  try {
    urlAnalizada = new URL(urlCruda.trim());
  } catch {
    throw new Error('URL must be a valid absolute http(s) URL.');
  }

  if (urlAnalizada.protocol !== 'https:' && urlAnalizada.protocol !== 'http:') {
    throw new Error('Only public http:// and https:// URLs are permitted.');
  }

  // Bloqueo de credenciales incrustadas (https://usuario:clave@host) para evitar confusión SSRF
  if (urlAnalizada.username || urlAnalizada.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  if (!NOMOS_PUERTOS_PUBLICOS.has(urlAnalizada.port)) {
    throw new Error('Only standard HTTP/HTTPS ports (80, 443) are audited.');
  }

  const anfitrion = urlAnalizada.hostname.toLowerCase();
  if (
    !anfitrion ||
    anfitrion === 'localhost' ||
    anfitrion.endsWith('.local') ||
    anfitrion.endsWith('.internal') ||
    anfitrion.endsWith('.localhost') ||
    /^[0-9.]+$/.test(anfitrion) ||
    anfitrion.includes(':')
  ) {
    throw new Error('Literal IP addresses and local/internal hostnames are excluded.');
  }

  if (anfitrionesPermitidos && anfitrionesPermitidos.length > 0) {
    // Política estricta por fuente: solo los anfitriones declarados en allowed_hosts (+ espejos)
    if (!isHostAllowed(anfitrion, anfitrionesPermitidos)) {
      throw new Error(`Host "${anfitrion}" is outside the declared allowed_hosts allowlist.`);
    }
  } else if (!isTrustedSuffix(anfitrion)) {
    throw new Error(`Host "${anfitrion}" is not in AUX trusted upstream publisher domains.`);
  }

  return urlAnalizada;
}

/** Elemento bruto extraído de un índice upstream antes de casarlo con una ranura. */
export interface RawDiscoveredItem {
  filename: string;
  original_url: string;
  release?: string;
  sha256?: string | null;
  size_bytes?: number | null;
  architecture?: string;
}

/**
 * Analiza manifiestos de sumas SHA-256 en formato GNU (`<hex>  archivo`)
 * y formato BSD (`SHA256 (archivo) = <hex>`).
 */
export function parseSha256Sums(textoManifiesto: string): Map<string, string> {
  const tablaKryptos = new Map<string, string>();
  for (const linea of textoManifiesto.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) continue;

    // Formato GNU estándar: "<64-hex>  archivo" o "<64-hex> *ruta/archivo"
    const coincidenciaGnu = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(limpia);
    if (coincidenciaGnu) {
      const huella = coincidenciaGnu[1].toLowerCase();
      const nombreArchivo = coincidenciaGnu[2].trim().split('/').pop() || coincidenciaGnu[2].trim();
      tablaKryptos.set(nombreArchivo, huella);
      continue;
    }

    // Formato BSD: "SHA256 (archivo) = <64-hex>"
    const coincidenciaBsd = /^SHA256\s*\(([^)]+)\)\s*=\s*([a-fA-F0-9]{64})$/i.exec(limpia);
    if (coincidenciaBsd) {
      const nombreArchivo = coincidenciaBsd[1].trim().split('/').pop() || coincidenciaBsd[1].trim();
      tablaKryptos.set(nombreArchivo, coincidenciaBsd[2].toLowerCase());
    }
  }
  return tablaKryptos;
}

/**
 * Extrae enlaces absolutos únicos desde un listado de directorio HTML
 * (`artifact-html`, `html-walk`, `nixos-channel`).
 */
export function parseArtifactHtml(documentoHtml: string, radixUrl: string): RawDiscoveredItem[] {
  const descubiertos: RawDiscoveredItem[] = [];
  const vistos = new Set<string>();
  const logosHref = /href\s*=\s*["']([^"'#]+)["']/gi;
  let coincidencia: RegExpExecArray | null;

  while ((coincidencia = logosHref.exec(documentoHtml)) !== null) {
    const enlaceCrudo = coincidencia[1].trim().replace(/&amp;/g, '&');
    if (
      !enlaceCrudo ||
      enlaceCrudo.startsWith('?') ||
      enlaceCrudo.startsWith('mailto:') ||
      enlaceCrudo.startsWith('javascript:')
    ) {
      continue;
    }
    try {
      const nexusResuelto = new URL(enlaceCrudo, radixUrl).toString();
      if (vistos.has(nexusResuelto)) continue;
      vistos.add(nexusResuelto);
      const ruta = new URL(nexusResuelto).pathname;
      const segmentoFinal = ruta.split('/').filter(Boolean).pop() || '';
      const nombreArchivo = decodificarSegmentoSeguro(segmentoFinal);
      if (!nombreArchivo) continue;
      descubiertos.push({ filename: nombreArchivo, original_url: nexusResuelto });
    } catch {
      continue;
    }
  }
  return descubiertos;
}

/**
 * Analiza índices textuales `latest-iso.txt` de Gentoo (`ruta_relativa tamaño_bytes`).
 */
export function parseGentooLatest(textoIndice: string, radixUrl: string): RawDiscoveredItem[] {
  const elementos: RawDiscoveredItem[] = [];
  for (const linea of textoIndice.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith('#')) continue;
    const columnas = limpia.split(/\s+/);
    const rutaRelativa = columnas[0];
    if (!rutaRelativa || rutaRelativa.startsWith('-')) continue;
    const tamanoBytes = columnas[1] && /^\d+$/.test(columnas[1]) ? Number(columnas[1]) : null;
    try {
      const nexusResuelto = new URL(rutaRelativa, radixUrl).toString();
      const nombreArchivo = rutaRelativa.split('/').pop() || rutaRelativa;
      elementos.push({ filename: nombreArchivo, original_url: nexusResuelto, size_bytes: tamanoBytes });
    } catch {
      continue;
    }
  }
  return elementos;
}

/**
 * Analizador ligero por bloques para `latest-releases.yaml` de Alpine Linux
 * (sin dependencias YAML externas).
 */
export function parseAlpineReleasesYaml(textoYaml: string, radixUrl: string): RawDiscoveredItem[] {
  const elementos: RawDiscoveredItem[] = [];
  const bloques = textoYaml.split(/\r?\n(?=-\s)/);

  for (const bloque of bloques) {
    const leerCampo = (clave: string): string | null => {
      const coincidencia = new RegExp(`(?:^|\\n)\\s*-?\\s*${clave}:\\s*["']?([^"'\\r\\n]+)["']?`).exec(bloque);
      return coincidencia ? coincidencia[1].trim() : null;
    };

    const nombreIso = leerCampo('iso');
    if (!nombreIso) continue;
    const version = leerCampo('version') || undefined;
    const kryptos = leerCampo('sha256');
    const tamanoTexto = leerCampo('size');
    const arquitectura = leerCampo('arch') || undefined;

    try {
      const nexusResuelto = new URL(nombreIso, radixUrl).toString();
      elementos.push({
        filename: nombreIso.split('/').pop() || nombreIso,
        original_url: nexusResuelto,
        release: version,
        sha256: kryptos && LOGOS_KRYPTOS_SHA256.test(kryptos) ? kryptos.toLowerCase() : null,
        size_bytes: tamanoTexto && /^\d+$/.test(tamanoTexto) ? Number(tamanoTexto) : null,
        architecture: arquitectura,
      });
    } catch {
      continue;
    }
  }
  return elementos;
}

/**
 * Analiza `releases.json` de Fedora seleccionando de forma iterativa la
 * versión numérica estable más alta (evita desbordamientos de pila en `Math.max`).
 */
export function parseFedoraReleasesJson(textoJson: string): RawDiscoveredItem[] {
  const registros = JSON.parse(textoJson) as Array<Record<string, unknown>>;
  if (!Array.isArray(registros)) {
    throw new Error('Invalid Fedora releases.json payload.');
  }

  let versionMaxima = -1;
  for (const entrada of registros) {
    const textoVersion = String(entrada.version ?? '');
    if (/^\d+$/.test(textoVersion)) {
      const numero = Number(textoVersion);
      if (numero > versionMaxima) versionMaxima = numero;
    }
  }
  if (versionMaxima < 0) {
    throw new Error('No numeric Fedora release version found.');
  }
  const versionVigente = String(versionMaxima);

  const elementos: RawDiscoveredItem[] = [];
  for (const entrada of registros) {
    if (String(entrada.version) !== versionVigente) continue;
    const enlace = String(entrada.link ?? '');
    if (!enlace) continue;
    const nombreArchivo = enlace.split('/').pop() || '';
    const huellaCruda = typeof entrada.sha256 === 'string' ? entrada.sha256.trim() : '';
    elementos.push({
      filename: nombreArchivo,
      original_url: enlace,
      release: versionVigente,
      sha256: LOGOS_KRYPTOS_SHA256.test(huellaCruda) ? huellaCruda.toLowerCase() : null,
      size_bytes: entrada.size ? Number(entrada.size) : null,
      architecture: typeof entrada.arch === 'string' ? entrada.arch : undefined,
    });
  }
  return elementos;
}

/**
 * Analiza la API JSON oficial de publicaciones de Arch Linux (`arch-releases`).
 */
export function parseArchReleasesJson(
  textoJson: string,
  radixArtefactos = 'https://geo.mirror.pkgbuild.com',
): RawDiscoveredItem[] {
  const documento = JSON.parse(textoJson) as { releases?: Array<Record<string, unknown>> };
  const publicaciones = Array.isArray(documento.releases) ? documento.releases : [];
  const elementos: RawDiscoveredItem[] = [];
  const baseLimpia = radixArtefactos.replace(/\/$/, '');

  for (const pub of publicaciones.slice(0, 12)) {
    const rutaIso = typeof pub.iso_url === 'string' ? pub.iso_url : '';
    const version = typeof pub.version === 'string' ? pub.version : undefined;
    if (!rutaIso) continue;
    const urlCompleta = rutaIso.startsWith('http')
      ? rutaIso
      : `${baseLimpia}${rutaIso.startsWith('/') ? '' : '/'}${rutaIso}`;
    const nombreArchivo = urlCompleta.split('/').pop() || '';
    elementos.push({
      filename: nombreArchivo,
      original_url: urlCompleta,
      release: version,
      sha256: typeof pub.sha256_sum === 'string' ? pub.sha256_sum.toLowerCase() : null,
      size_bytes: pub.file_length ? Number(pub.file_length) : null,
      architecture: 'x86_64',
    });
  }
  return elementos;
}

/**
 * Analiza respuestas de la API REST de GitHub Releases (`github-assets`).
 */
export function parseGithubReleaseJson(textoJson: string): RawDiscoveredItem[] {
  const documento = JSON.parse(textoJson) as {
    tag_name?: string;
    assets?: Array<Record<string, unknown>>;
  };
  const etiqueta = typeof documento.tag_name === 'string' ? documento.tag_name.replace(/^v/, '') : undefined;
  const activos = Array.isArray(documento.assets) ? documento.assets : [];

  return activos
    .filter((activo) => typeof activo.browser_download_url === 'string' && typeof activo.name === 'string')
    .map((activo) => {
      const digestCrudo = typeof activo.digest === 'string' ? activo.digest : '';
      const kryptos = digestCrudo.startsWith('sha256:') ? digestCrudo.slice(7).toLowerCase() : null;
      return {
        filename: String(activo.name),
        original_url: String(activo.browser_download_url),
        release: etiqueta,
        sha256: kryptos && LOGOS_KRYPTOS_SHA256.test(kryptos) ? kryptos : null,
        size_bytes: typeof activo.size === 'number' ? activo.size : null,
      };
    });
}

/**
 * Analiza canales RSS de SourceForge (`artifact-rss`), soportando tanto
 * `<link>URL</link>` directo como bloques `<![CDATA[URL]]>`.
 */
export function parseSourceForgeRss(textoXml: string): RawDiscoveredItem[] {
  const elementos: RawDiscoveredItem[] = [];
  const logosItem = /<item>([\s\S]*?)<\/item>/gi;
  let coincidencia: RegExpExecArray | null;

  while ((coincidencia = logosItem.exec(textoXml)) !== null) {
    const bloque = coincidencia[1];
    const coincidenciaEnlace = /<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i.exec(bloque);
    if (!coincidenciaEnlace) continue;
    const enlaceSinSufijo = coincidenciaEnlace[1].trim().replace(/\/download$/, '');
    if (!enlaceSinSufijo) continue;
    const nombreArchivo = decodificarSegmentoSeguro(enlaceSinSufijo.split('/').pop() || '');
    if (!nombreArchivo) continue;
    const coincidenciaTamano = /filesize="(\d+)"/i.exec(bloque);
    elementos.push({
      filename: nombreArchivo,
      original_url: `${enlaceSinSufijo}/download`,
      size_bytes: coincidenciaTamano ? Number(coincidenciaTamano[1]) : null,
    });
  }
  return elementos;
}

/**
 * Analiza fuentes basadas en índice de sumas de verificación (`checksum-index`),
 * reconstruyendo cada URL de descarga a partir de `artifact_base` y `artifact_template`.
 */
export function parseChecksumIndex(textoManifiesto: string, fons: DownloadSource): RawDiscoveredItem[] {
  const tablaKryptos = parseSha256Sums(textoManifiesto);
  const radix = (fons.artifact_base || fons.url).replace(/\/$/, '');
  const logosPatron = fons.filename_pattern ? pythonRegexToJs(fons.filename_pattern) : null;
  const elementos: RawDiscoveredItem[] = [];

  for (const [nombreArchivo, huellaSha256] of tablaKryptos.entries()) {
    let version: string | undefined;
    if (logosPatron) {
      const coincidencia = logosPatron.exec(nombreArchivo);
      if (!coincidencia) continue;
      version = coincidencia.groups?.release;
    }
    const rutaRelativa =
      fons.artifact_template && version
        ? fons.artifact_template.replace('{release}', version).replace('{filename}', nombreArchivo)
        : nombreArchivo;
    elementos.push({
      filename: nombreArchivo,
      original_url: `${radix}/${rutaRelativa.replace(/^\//, '')}`,
      release: version,
      sha256: huellaSha256,
    });
  }
  return elementos;
}

/**
 * Analiza archivos XML Metalink (`publisher-metalink`, ej. openSUSE)
 * extrayendo huella SHA-256, tamaño y URL directa del artefacto.
 */
export function parseMetalinkXml(textoXml: string, fons: DownloadSource): RawDiscoveredItem[] {
  const coincidenciaHash = /<hash\s+type=["']sha-?256["'][^>]*>([a-fA-F0-9]{64})<\/hash>/i.exec(textoXml);
  const coincidenciaTamano = /<size>(\d+)<\/size>/i.exec(textoXml);
  const coincidenciaUrl = /<url[^>]*>(https?:\/\/[^<]+)<\/url>/i.exec(textoXml);
  const urlOriginal = fons.artifact_url || (coincidenciaUrl ? coincidenciaUrl[1].trim() : fons.url);
  const nombreArchivo = urlOriginal.split('/').pop()?.split('?')[0] || 'artifact.iso';

  return [
    {
      filename: nombreArchivo,
      original_url: urlOriginal,
      release: fons.release,
      sha256: coincidenciaHash ? coincidenciaHash[1].toLowerCase() : null,
      size_bytes: coincidenciaTamano ? Number(coincidenciaTamano[1]) : null,
    },
  ];
}

/**
 * Comparador natural de cadenas de versión (por ejemplo `3.24.4` > `3.24.2`,
 * `12.10.0` > `12.9.0`) utilizado para seleccionar el artefacto más reciente.
 */
export function compareVersionStrings(versionA: string, versionB: string): number {
  const partesA = versionA.split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const partesB = versionB.split(/[^0-9a-zA-Z]+/).filter(Boolean);
  const longitudMaxima = Math.max(partesA.length, partesB.length);

  for (let indice = 0; indice < longitudMaxima; indice++) {
    const segmentoA = partesA[indice] || '';
    const segmentoB = partesB[indice] || '';
    const numA = /^\d+$/.test(segmentoA) ? Number(segmentoA) : NaN;
    const numB = /^\d+$/.test(segmentoB) ? Number(segmentoB) : NaN;
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
      if (numA !== numB) return numA - numB;
    } else if (segmentoA !== segmentoB) {
      return segmentoA.localeCompare(segmentoB);
    }
  }
  return 0;
}

/**
 * Empareja los elementos descubiertos en el índice upstream con las ranuras
 * (`download_slots`) declaradas para una fuente, seleccionando la versión más
 * alta por ranura e inyectando las sumas oficiales SHA-256 disponibles.
 */
export function matchArtifactsToSlots(
  descubiertos: RawDiscoveredItem[],
  ranuras: DownloadSlot[],
  fons: DownloadSource,
  tablaKryptos: Map<string, string>,
  urlFuenteChecksums: string | null,
): ResolvedArtifact[] {
  const resueltos: ResolvedArtifact[] = [];

  // Caso A: fuente sin ranuras explícitas — aplica el patrón de la propia fuente
  if (ranuras.length === 0) {
    const patronFuente = fons.pattern || fons.filename_pattern;
    const logosFuente = patronFuente ? pythonRegexToJs(patronFuente) : null;

    for (const elemento of descubiertos) {
      let version = elemento.release || fons.release || 'latest';
      if (logosFuente) {
        const coincidencia = logosFuente.exec(elemento.filename);
        if (!coincidencia) continue;
        if (coincidencia.groups?.release) version = coincidencia.groups.release;
      }
      const huella = elemento.sha256 || tablaKryptos.get(elemento.filename) || null;
      resueltos.push({
        slot_id: null,
        family: fons.defaults?.family || fons.id.split('-')[0],
        architecture: elemento.architecture || fons.defaults?.architecture || 'x86_64',
        filename: elemento.filename,
        release: version,
        original_url: elemento.original_url,
        sha256: huella,
        checksum_source: huella ? urlFuenteChecksums || fons.url : null,
        size_bytes: elemento.size_bytes ?? null,
      });
    }
    return resueltos.slice(0, 24);
  }

  // Caso B: fuente con ranuras declaradas — resuelve el mejor candidato por cada ranura
  for (const ranura of ranuras) {
    const textoPatron = ranura.filename_pattern || ranura.pattern || fons.pattern || fons.filename_pattern;
    const logosRanura = textoPatron ? pythonRegexToJs(textoPatron) : null;

    const candidatos: Array<{ elemento: RawDiscoveredItem; version: string }> = [];
    for (const elemento of descubiertos) {
      if (logosRanura) {
        const coincidencia = logosRanura.exec(elemento.filename);
        if (!coincidencia) continue;
        const version = coincidencia.groups?.release || elemento.release || ranura.release || fons.release || 'latest';
        candidatos.push({ elemento, version });
      } else {
        candidatos.push({
          elemento,
          version: elemento.release || ranura.release || fons.release || 'latest',
        });
      }
    }

    if (candidatos.length === 0) continue;

    // Selecciona la versión de publicación más alta para la ranura
    candidatos.sort((a, b) => compareVersionStrings(b.version, a.version));
    const ganador = candidatos[0];
    const huella = ganador.elemento.sha256 || tablaKryptos.get(ganador.elemento.filename) || null;

    resueltos.push({
      slot_id: ranura.id,
      slot_label: ranura.label,
      family: ranura.family,
      architecture: ranura.architecture,
      filename: ganador.elemento.filename,
      release: ganador.version,
      original_url: ganador.elemento.original_url,
      sha256: huella,
      checksum_source: huella ? urlFuenteChecksums || fons.url : null,
      size_bytes: ganador.elemento.size_bytes ?? null,
    });
  }

  return resueltos;
}

/**
 * Contrasta una URL candidata de reparación (`catalog_repair`) frente a una
 * ranura forzada o automáticamente frente a las 71 ranuras declaradas.
 */
export function matchCandidateToSlot(
  urlCruda: string,
  ranuras: DownloadSlot[],
  fuentes: DownloadSource[],
  ranuraForzadaId?: string,
): { slot: DownloadSlot | null; source: DownloadSource | null; release: string | null } {
  const segmentoFinal = new URL(urlCruda).pathname.split('/').pop() || '';
  const nombreArchivo = decodificarSegmentoSeguro(segmentoFinal);
  const fuentesPorId = new Map(fuentes.map((f) => [f.id, f]));

  if (ranuraForzadaId) {
    const ranura = ranuras.find((r) => r.id === ranuraForzadaId) || null;
    if (!ranura) return { slot: null, source: null, release: null };
    const fons = fuentesPorId.get(ranura.source_id) || null;
    const patron = ranura.filename_pattern || ranura.pattern || fons?.pattern;
    let version: string | null = ranura.release || null;

    if (patron) {
      const coincidencia = pythonRegexToJs(patron).exec(nombreArchivo);
      if (!coincidencia) {
        throw new Error(`Filename "${nombreArchivo}" does not match slot "${ranura.id}" pattern: ${patron}`);
      }
      if (coincidencia.groups?.release) version = coincidencia.groups.release;
    }
    return { slot: ranura, source: fons, release: version };
  }

  // Emparejamiento automático sobre el conjunto completo de ranuras
  for (const ranura of ranuras) {
    const fons = fuentesPorId.get(ranura.source_id) || null;
    const patron = ranura.filename_pattern || ranura.pattern || fons?.pattern;
    if (!patron) continue;
    const coincidencia = pythonRegexToJs(patron).exec(nombreArchivo);
    if (coincidencia) {
      return {
        slot: ranura,
        source: fons,
        release: coincidencia.groups?.release || ranura.release || null,
      };
    }
  }

  return { slot: null, source: null, release: null };
}
