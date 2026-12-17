/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · BATERÍA DE PRUEBAS UNITARIAS Y REGRESIÓN (NODE:TEST)
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Verifica de forma determinista la lógica pura de AUX:
 *   1. Codificación/decodificación PASCDE de 24 bits y fusión de instantáneas
 *      `aux-status-v1` (incluyendo tolerancia de 60 s ante deriva de reloj).
 *   2. Guardas anti-SSRF del rastreador (lista blanca estricta por fuente,
 *      `mirror_redirect_origins`, credenciales embebidas, IPv6 mapeado a IPv4,
 *      rangos RFC 5737) y los 12 analizadores de formatos oficiales.
 *   3. Validación de instalador (escape POSIX), compilación iPXE (bloqueo de
 *      inyección de saltos de línea y metacaracteres) y evidencia de arranque.
 *   4. Integridad del catálogo sincronizado `8.0.1-beta.9` (367 entradas,
 *      familias Windows/macOS, 46 fuentes y 71 ranuras).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - veritas          (lat. verdad/prueba)   : aserciones deterministas
 *   - codexBase        (lat. entrada base)    : recurso sintético de prueba
 *   - fonsPrueba       (lat. fuente prueba)   : definición de fuente oficial
 *   - catalogoDisco    (cast. catálogo disco) : verificación del JSON sincronizado
 * ============================================================================
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  encodeWord24,
  decodeWord24,
  decodePolicyActions,
  togglePolicyBit,
  togglePriorityBit,
  mergeStatusSnapshot,
  formatBytes,
} from './policy24';
import {
  buildEffectiveAllowedHosts,
  pythonRegexToJs,
  isHostAllowed,
  isPrivateOrReservedIp,
  validatePublicCrawlUrl,
  parseArtifactHtml,
  parseSha256Sums,
  parseGentooLatest,
  parseAlpineReleasesYaml,
  parseFedoraReleasesJson,
  parseArchReleasesJson,
  parseGithubReleaseJson,
  parseSourceForgeRss,
  parseMetalinkXml,
  matchArtifactsToSlots,
} from './crawler';
import {
  clasificarCategoriaRecurso,
  construirAnfitrionesCatalogo,
  construirEntradaCatalogoDesdeVariante,
  derivarUrlIndicePadre,
  descubrirVariantesDeIndice,
  detectarArquitectura,
  detectarEdicion,
  esArtefactoDescargable,
  intercalarPorFamilia,
  parseIpxeMenuScript,
} from './variants';
import { validateInstallerSelection, generateProfileScript } from './installer';
import {
  validateCustomIpxeRecipe,
  buildStructuredIpxeRecipe,
  generateComponentsIpxe,
  validateBootEvidence,
} from './ipxe';
import {
  fusionarPropuestaSemanal,
  LIMES_BYTES_PROPUESTA,
  LIMES_ENTRADAS_PROPUESTA,
  validarUrlPublicaPropuesta,
} from './proposal';
import {
  construirPlantillasDespliegue,
  PHAROS_ASK_JEEVES,
  resolverModoEdicionInicial,
} from './edition';
import {
  buscarCandidatosCatalogo,
  construirComandoCurlCliente,
  construirSnippetsCliente,
  extraerJsonDeTextoIa,
  extraerTextoDeRespuestaProveedor,
  sanearRecetaCookmasterIa,
  sanearRecomendacionesIa,
} from './aiCatalog';
import {
  anexarRegistroCrawl,
  anexarRegistroMenu,
  crearTabulariumVacio,
  debeRegistrarOperacion,
  type PoliticaRegistroAux,
} from './registry';
import type {
  CatalogBundle,
  CatalogEntry,
  CrawlerBundle,
  DownloadSlot,
  DownloadSource,
  InstallerSelection,
  SoftwareCatalog,
} from '../types/aux';

test('policy24 8.0.1-beta.9 codifica y decodifica PASCDE de 24 bits con cuarteto editable P', () => {
  assert.equal(encodeWord24('E15', 4, 4, '0'), '044E15');
  assert.equal(encodeWord24('E15', 4, 4, '5'), '544E15');
  assert.deepEqual(decodeWord24('544E15'), {
    priority: '5',
    availability: 4,
    state: 4,
    policy: 'E15',
  });
  // Bit 22 = Mandatory (0x4), Bit 20 = User (0x1)
  assert.equal(togglePriorityBit('0', 22, true), '4');
  assert.equal(togglePriorityBit('4', 20, true), '5');
  assert.equal(togglePriorityBit('5', 22, false), '1');
  assert.throws(() => encodeWord24('ZZZ', 0, 0), /hexadecimal/);
});

test('policy24 exige Archive implica Preserve y deriva reglas combinatorias exactas', () => {
  const archivado = togglePolicyBit('E15', 7, true);
  assert.equal(archivado, 'E95');
  const praxis = decodePolicyActions(archivado, 'debian-testing-amd64');
  assert.equal(praxis.archive, true);
  assert.equal(praxis.preserve, true);
  assert.equal(praxis.archiveImpliesPreserve, true);
  assert.deepEqual(praxis.locations, ['ram', 'origin']);
  assert.equal(praxis.crawlLevel, 2);
});

test('crawler endurece SSRF: lista blanca estricta por fuente, mirror_redirect_origins, credenciales e IPv6 hex-mapeado', () => {
  assert.equal(isHostAllowed('mirror.ftp.acc.umu.se', ['cdimage.debian.org', '*.ftp.acc.umu.se']), true);
  assert.equal(isHostAllowed('evil.example.com', ['cdimage.debian.org', '*.ftp.acc.umu.se']), false);

  // Rangos privados/reservados IPv4 e IPv6 (incluyendo hex-mapeado y loopback expandido)
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.0.2.1'), true); // RFC 5737 TEST-NET-1
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:7f00:1'), true); // IPv6 hex-mapeado a 127.0.0.1
  assert.equal(isPrivateOrReservedIp('0:0:0:0:0:0:0:1'), true); // Loopback IPv6 expandido
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('2001:db8::1'), true); // Documentación IPv6
  assert.equal(isPrivateOrReservedIp('151.101.2.132'), false);

  // Rechazo de SSRF, .localhost, puertos no estándar y credenciales embebidas
  assert.throws(() => validatePublicCrawlUrl('http://127.0.0.1/test.iso'), /excluded/);
  assert.throws(() => validatePublicCrawlUrl('https://localhost/test.iso'), /excluded/);
  assert.throws(() => validatePublicCrawlUrl('https://foo.localhost/test.iso'), /excluded/);
  assert.throws(() => validatePublicCrawlUrl('https://user:pass@cdimage.debian.org/a.iso'), /credentials/);
  assert.throws(() => validatePublicCrawlUrl('https://cdimage.debian.org:8443/test.iso'), /ports/);
  assert.throws(() => validatePublicCrawlUrl('https://evil.example.com/file.iso'), /trusted/);

  // Regresión crítica: cuando allowedHosts está definido, NO debe caer a TRUSTED_SUFFIXES globales
  assert.throws(
    () => validatePublicCrawlUrl('https://dl-cdn.alpinelinux.org/alpine.iso', ['cdimage.debian.org']),
    /allowed_hosts/,
  );

  // Fusión de allowed_hosts + mirror_redirect_origins
  const fonsMirror: DownloadSource = {
    id: 'fedora-downloads',
    url: 'https://fedoraproject.org/releases.json',
    format: 'fedora-artifacts',
    allowed_hosts: ['fedoraproject.org', 'download.fedoraproject.org'],
    mirror_redirect_origins: ['https://download-ib01.fedoraproject.org', 'mirrors.kernel.org'],
  };
  const hostsEfectivos = buildEffectiveAllowedHosts(fonsMirror);
  assert.ok(hostsEfectivos.includes('download-ib01.fedoraproject.org'));
  assert.ok(hostsEfectivos.includes('mirrors.kernel.org'));

  assert.doesNotThrow(() =>
    validatePublicCrawlUrl('https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA256SUMS', [
      'cdimage.debian.org',
    ]),
  );
});

test('crawler analiza regex Python, HTML con &amp; y % literales, SHA256SUMS, Gentoo, Alpine YAML, Fedora, Arch, GitHub, RSS CDATA y Metalink', () => {
  const regex = pythonRegexToJs('(?i)debian-(?P<release>[0-9]+\\.[0-9]+\\.[0-9]+)-amd64-netinst\\.iso');
  const coincidencia = regex.exec('debian-13.7.0-amd64-netinst.iso');
  assert.equal(coincidencia?.groups?.release, '13.7.0');

  const sumas = parseSha256Sums(
    `${'a'.repeat(64)}  debian-13.7.0-amd64-netinst.iso\nSHA256 (foo.iso) = ${'b'.repeat(64)}\n`,
  );
  assert.equal(sumas.get('debian-13.7.0-amd64-netinst.iso'), 'a'.repeat(64));
  assert.equal(sumas.get('foo.iso'), 'b'.repeat(64));

  // HTML con entidades &amp; y secuencias % malformadas que no deben lanzar URIError
  const elementosHtml = parseArtifactHtml(
    '<a href="debian-13.6.0-amd64-netinst.iso?a=1&amp;b=2">old</a><a href="debian-13.7.0-amd64-netinst.iso">new</a><a href="broken%ZZ.iso">broken</a>',
    'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/',
  );
  assert.equal(elementosHtml.length, 3);

  const fonsPrueba: DownloadSource = {
    id: 'debian-stable-amd64',
    url: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/',
    format: 'artifact-html',
    allowed_hosts: ['cdimage.debian.org'],
  };
  const ranuras: DownloadSlot[] = [
    {
      id: 'd01-debian-stable-amd64',
      source_id: 'debian-stable-amd64',
      filename_pattern: 'debian-(?P<release>[0-9]+\\.[0-9]+\\.[0-9]+)-amd64-netinst\\.iso',
      family: 'debian',
      architecture: 'x86_64',
      kind: 'install',
      download_class: 'light',
    },
  ];
  const emparejados = matchArtifactsToSlots(elementosHtml, ranuras, fonsPrueba, sumas, 'https://cdimage.debian.org/SHA256SUMS');
  assert.equal(emparejados.length, 1);
  assert.equal(emparejados[0].release, '13.7.0');
  assert.equal(emparejados[0].sha256, 'a'.repeat(64));

  // Gentoo latest txt
  const gentoo = parseGentooLatest(
    '# comment\n20261122T170107Z/install-amd64-minimal-20261122T170107Z.iso 312475648\n',
    'https://distfiles.gentoo.org/releases/amd64/autobuilds/latest-install-amd64-minimal.txt',
  );
  assert.equal(gentoo[0].filename, 'install-amd64-minimal-20261122T170107Z.iso');
  assert.equal(gentoo[0].size_bytes, 312475648);

  // Alpine YAML
  const alpine = parseAlpineReleasesYaml(
    `-\n  arch: x86_64\n  version: 3.24.4\n  iso: alpine-standard-3.24.4-x86_64.iso\n  size: 245000000\n  sha256: ${'c'.repeat(64)}\n`,
    'https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/x86_64/latest-releases.yaml',
  );
  assert.equal(alpine[0].release, '3.24.4');
  assert.equal(alpine[0].sha256, 'c'.repeat(64));

  // Fedora JSON
  const fedora = parseFedoraReleasesJson(
    JSON.stringify([
      { version: '44', arch: 'x86_64', link: 'https://download.fedoraproject.org/old.iso', sha256: '1'.repeat(64) },
      { version: '45', arch: 'x86_64', link: 'https://download.fedoraproject.org/new.iso', sha256: '2'.repeat(64), size: 999 },
    ]),
  );
  assert.equal(fedora.length, 1);
  assert.equal(fedora[0].release, '45');

  // Arch JSON
  const arch = parseArchReleasesJson(
    JSON.stringify({ releases: [{ version: '2026.11.01', iso_url: '/iso/2026.11.01/archlinux-2026.11.01-x86_64.iso', sha256_sum: 'd'.repeat(64) }] }),
    'https://geo.mirror.pkgbuild.com',
  );
  assert.equal(arch[0].original_url, 'https://geo.mirror.pkgbuild.com/iso/2026.11.01/archlinux-2026.11.01-x86_64.iso');

  // GitHub release JSON
  const github = parseGithubReleaseJson(
    JSON.stringify({ tag_name: 'v2.0.99', assets: [{ name: 'netboot.xyz.efi', browser_download_url: 'https://github.com/a/b/netboot.xyz.efi', size: 12345 }] }),
  );
  assert.equal(github[0].release, '2.0.99');

  // RSS con y sin CDATA + Metalink
  const rss = parseSourceForgeRss(
    '<rss><item><link><![CDATA[https://sourceforge.net/projects/dban/files/dban-2.3.0.iso/download]]></link></item></rss>',
  );
  assert.equal(rss[0].filename, 'dban-2.3.0.iso');

  const metalink = parseMetalinkXml(`<metalink><hash type="sha-256">${'e'.repeat(64)}</hash><size>555</size></metalink>`, {
    id: 'opensuse-installer',
    url: 'https://download.opensuse.org/test?metalink',
    format: 'publisher-metalink',
    allowed_hosts: ['download.opensuse.org'],
    artifact_url: 'https://download.opensuse.org/agama.iso',
    release: '16.0',
  });
  assert.equal(metalink[0].sha256, 'e'.repeat(64));
});

test('mergeStatusSnapshot actualiza observaciones A/S preservando P y CDE, y tolera leve deriva de reloj (<= 60 s)', () => {
  const ahoraMs = Date.now();
  const ahoraIso = new Date(ahoraMs).toISOString();
  const leveFuturoIso = new Date(ahoraMs + 25_000).toISOString(); // +25 s dentro de tolerancia
  const futuroExcesivoIso = new Date(ahoraMs + 5 * 60_000).toISOString(); // +5 min debe rechazarse

  const codexBase: CatalogEntry = {
    id: 'debian-testing-amd64',
    name: 'debian-testing-amd64',
    family: 'debian',
    release: 'testing',
    architecture: 'amd64',
    kind: 'installer',
    download_class: 'light',
    artifact_type: 'iso',
    original_url: 'https://cdimage.debian.org/debian.iso',
    source_index: '',
    sha256: 'abc',
    checksum_source: '',
    size_bytes: 900_000_000,
    priority: '4',
    policy: 'E15',
    availability: 0,
    state: 0,
    known_mask: 0,
    identity: 'id-123',
    has_recipe: true,
    audit: {
      status: 'reachable',
      verified: true,
      http_status: 200,
      checked_at: ahoraIso,
      integrity: 'official-sha256-matched',
      boot_test: 'not-tested',
    },
  };

  const resultadoValido = mergeStatusSnapshot([codexBase], {
    schema: 'aux-status-v1',
    checked_at: leveFuturoIso,
    entries: [{ id: 'debian-testing-amd64', word24: '05F004', identity: 'id-123', boot_test: { status: 'login-reached' } }],
  });

  assert.equal(resultadoValido.entries[0].priority, '4');
  assert.equal(resultadoValido.entries[0].policy, 'E15');
  assert.equal(resultadoValido.entries[0].availability, 5);
  assert.equal(resultadoValido.entries[0].state, 15);
  assert.equal(resultadoValido.updatedCount, 1);

  assert.throws(
    () =>
      mergeStatusSnapshot([codexBase], {
        schema: 'aux-status-v1',
        checked_at: futuroExcesivoIso,
        entries: [{ id: 'debian-testing-amd64', word24: '05F004', identity: 'id-123' }],
      }),
    /expired|invalid timestamp/,
  );
});

test('installer escapa valores POSIX y valida usuarios; iPXE bloquea metacaracteres y saltos de línea', () => {
  const seleccionValida: InstallerSelection = {
    distribution: 'alpine',
    mode: 'root',
    root: '/mnt/aux-alpine',
    iso: '',
    output: '',
    iso_sha256: '',
    environment: '',
    groups: ['base'],
    roles: ['aux-assist'],
    identity: { hostname: 'aux-node-01', locale: 'en_US.UTF-8', timezone: 'Europe/Andorra', user: 'operator' },
  };
  assert.deepEqual(validateInstallerSelection(seleccionValida), []);
  const catalogoSimulado: SoftwareCatalog = {
    distribution: 'alpine',
    release: 'edge',
    architecture: 'x86_64',
    retrieved_at: '2026-11-28',
    tasksel_version: '',
    environments: [],
    groups: [{ id: 'base', label: 'Base', description: 'Core', section: 'user', visible: true, parents: [], packages: ['alpine-base'] }],
  };
  const guion = generateProfileScript(seleccionValida, catalogoSimulado, {
    alpine: '#!/bin/sh\napk add __AUX_PACKAGES__\n',
    debian: '',
    fedora: '',
  });
  assert.match(guion.content, /printf '%s\\n' 'aux-node-01' > \/etc\/hostname/);

  // Rechazo de metacaracteres shell y de inyección de saltos de línea en iPXE
  const ipxeInseguro = validateCustomIpxeRecipe({
    id: 'custom-arch',
    title: 'Arch\nitem --key x hacked',
    family: 'arch',
    release: '2026.11',
    architecture: 'x86_64',
    kernelUrl: 'https://geo.mirror.pkgbuild.com/vmlinuz',
    initrdUrl: 'https://geo.mirror.pkgbuild.com/initrd',
    kernelArgs: 'ip=dhcp; id',
    procedureUrl: '',
    notes: '',
  });
  assert.ok(ipxeInseguro.length >= 2);

  const ipxeValido = buildStructuredIpxeRecipe({
    id: 'custom-arch',
    title: 'Arch Netboot',
    family: 'arch',
    release: '2026.11',
    architecture: 'x86_64',
    kernelUrl: 'https://geo.mirror.pkgbuild.com/vmlinuz',
    initrdUrl: 'https://geo.mirror.pkgbuild.com/initrd',
    kernelArgs: 'initrd=initrd ip=dhcp',
    procedureUrl: '',
    notes: '',
  });
  assert.match(generateComponentsIpxe([ipxeValido], '8.0.1-beta.9'), /8\.0\.1-beta\.9/);
  assert.equal(
    validateBootEvidence({
      resource_id: 'x',
      identity: 'y',
      environment: 'QEMU',
      firmware: 'UEFI',
      log_sha256: 'a'.repeat(64),
    }).errors.length,
    0,
  );
  assert.equal(formatBytes(977272832), '932 MiB');
});

test('datos sincronizados 8.1-beta.1 integran propuesta semanal de Avatar (685 entradas, 161 familias, aux-minimal-ipxe, Windows/macOS, 46 fuentes y 71 ranuras)', () => {
  const catalogoDisco = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'src/data/catalog.json'), 'utf-8'),
  ) as CatalogBundle;
  const fuentesDisco = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'src/data/crawler_sources.json'), 'utf-8'),
  ) as CrawlerBundle;

  assert.equal(catalogoDisco.version, '8.1-beta.1');
  assert.equal(catalogoDisco.entries.length, 685);
  assert.equal(new Set(catalogoDisco.entries.map((e) => e.family)).size, 161);
  assert.ok(catalogoDisco.entries.some((e) => e.family === 'aux' && e.id === 'aux-minimal-ipxe'));
  assert.ok(catalogoDisco.entries.some((e) => e.family === 'windows'));
  assert.ok(catalogoDisco.entries.some((e) => e.family === 'macos'));
  assert.equal(
    catalogoDisco.entries.find((e) => e.id === 'alpine-netboot-x86_64-alpine-netboot-3')?.release,
    '3.25.0',
  );
  assert.equal(
    catalogoDisco.recipes.find((r) => r.id === 'aux-debian-netboot-amd64')?.release,
    '13.8',
  );
  assert.equal(catalogoDisco.weekly_proposal?.timestamp, '2026-12-12');
  assert.equal(catalogoDisco.weekly_proposal?.updated_count, 20);
  assert.equal(catalogoDisco.weekly_proposal?.added_count, 318);
  assert.equal(catalogoDisco.weekly_proposal?.deduped_count, 4);

  assert.equal(fuentesDisco.version, '8.0.1-beta.9');
  assert.equal(fuentesDisco.download_sources.length, 46);
  assert.equal(fuentesDisco.download_slots.length, 71);
});

test('variants descubre variantes hermanas (newer-release, arch, edition, netboot, checksums), evita duplicados y construye entradas válidas', () => {
  const codexBase: CatalogEntry = {
    id: 'debian-stable-amd64',
    name: 'Debian Stable Netinst',
    family: 'debian',
    release: '13.6.0',
    architecture: 'amd64',
    kind: 'install',
    download_class: 'light',
    artifact_type: 'iso',
    original_url: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-13.6.0-amd64-netinst.iso',
    source_index: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/',
    sha256: '',
    checksum_source: '',
    size_bytes: 0,
    priority: '0',
    policy: 'E15',
    availability: 0,
    state: 0,
    known_mask: 0,
    identity: 'seed-deb',
    has_recipe: false,
    audit: {
      status: 'not-checked',
      verified: false,
      http_status: null,
      checked_at: '',
      integrity: 'unverified',
      boot_test: 'not-tested',
    },
  };

  assert.equal(
    derivarUrlIndicePadre(codexBase),
    'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/',
  );

  // Traducción de enlaces de descarga GitHub a API de releases
  const codexGh: CatalogEntry = {
    ...codexBase,
    id: 'netboot-xyz-efi',
    original_url: 'https://github.com/netbootxyz/netboot.xyz/releases/download/2.0.90/netboot.xyz.efi',
    source_index: '',
  };
  assert.equal(
    derivarUrlIndicePadre(codexGh),
    'https://api.github.com/repos/netbootxyz/netboot.xyz/releases/latest',
  );

  // Lista blanca estricta por recurso: incluye espejos de Debian pero NO anfitriones ajenos
  const anfitriones = construirAnfitrionesCatalogo(codexBase, []);
  assert.ok(anfitriones.includes('cdimage.debian.org'));
  assert.ok(anfitriones.includes('*.ftp.acc.umu.se'));
  assert.ok(!anfitriones.includes('dl-cdn.alpinelinux.org'));

  // Clasificación de arquitectura, edición y filtrado de ruido
  assert.equal(detectarArquitectura('alpine-standard-3.24.4-aarch64.iso'), 'aarch64');
  assert.equal(detectarEdicion('debian-live-13.6.0-amd64-kde.iso'), 'kde');
  assert.equal(esArtefactoDescargable('debian-13.7.0-amd64-netinst.iso'), true);
  assert.equal(esArtefactoDescargable('SHA256SUMS'), true);
  assert.equal(esArtefactoDescargable('debian-13.7.0-amd64-netinst.iso.asc'), false);
  assert.equal(esArtefactoDescargable('index.html'), false);

  const tablaKryptos = new Map<string, string>([
    ['debian-13.7.0-amd64-netinst.iso', 'f'.repeat(64)],
  ]);

  const variantes = descubrirVariantesDeIndice(
    codexBase,
    [
      // Mismo archivo padre -> debe filtrarse
      { filename: 'debian-13.6.0-amd64-netinst.iso', original_url: codexBase.original_url },
      // Nueva versión
      {
        filename: 'debian-13.7.0-amd64-netinst.iso',
        original_url: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-13.7.0-amd64-netinst.iso',
      },
      // Variante de arquitectura
      {
        filename: 'debian-13.6.0-arm64-netinst.iso',
        original_url: 'https://cdimage.debian.org/debian-cd/current/arm64/iso-cd/debian-13.6.0-arm64-netinst.iso',
      },
      // Variante de edición
      {
        filename: 'debian-13.6.0-amd64-dvd-1.iso',
        original_url: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-dvd/debian-13.6.0-amd64-dvd-1.iso',
      },
      // Manifiesto de sumas
      {
        filename: 'SHA256SUMS',
        original_url: 'https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA256SUMS',
      },
    ],
    new Set([codexBase.original_url.toLowerCase()]),
    new Set(['debian-13.6.0-amd64-netinst.iso']),
    tablaKryptos,
    codexBase.source_index,
  );

  assert.equal(variantes.length, 4);
  assert.equal(variantes[0].kind, 'newer-release');
  assert.equal(variantes[0].sha256, 'f'.repeat(64));
  assert.equal(variantes[0].already_in_catalog, false);
  assert.ok(variantes.some((v) => v.kind === 'arch-variant' && v.architecture === 'aarch64'));
  assert.ok(variantes.some((v) => v.kind === 'edition-variant' && v.edition === 'dvd'));
  assert.ok(variantes.some((v) => v.kind === 'checksum-manifest'));

  // Conversión determinista a CatalogEntry con resolución de colisiones de ID
  const idsExistentes = new Set(['debian-stable-amd64', variantes[0].id]);
  const nuevaEntrada = construirEntradaCatalogoDesdeVariante(codexBase, variantes[0], idsExistentes);
  assert.notEqual(nuevaEntrada.id, variantes[0].id);
  assert.equal(nuevaEntrada.family, 'debian');
  assert.equal(nuevaEntrada.policy, 'E15');
  assert.equal(nuevaEntrada.sha256, 'f'.repeat(64));
});

test('variants cubre todas las distros y herramientas: iPXE, SourceForge RSS, categorías y reparto rotativo por familia', () => {
  const crearEntrada = (overrides: Partial<CatalogEntry>): CatalogEntry => ({
    id: 'x',
    name: 'x',
    family: 'arch',
    release: 'latest',
    architecture: 'x86_64',
    kind: 'install',
    download_class: 'light',
    artifact_type: 'iso',
    original_url: 'https://archlinux.org/iso/arch.iso',
    source_index: '',
    sha256: '',
    checksum_source: '',
    size_bytes: 0,
    priority: '0',
    policy: 'E15',
    availability: 0,
    state: 0,
    known_mask: 0,
    identity: 'id-x',
    has_recipe: false,
    audit: {
      status: 'not-checked',
      verified: false,
      http_status: null,
      checked_at: '',
      integrity: 'unverified',
      boot_test: 'not-tested',
    },
    ...overrides,
  });

  // 1. Menú iPXE (boot.netboot.xyz/clonezilla.ipxe) -> analiza script directamente
  const codexIpxe = crearEntrada({
    id: 'netboot-clonezilla-ipxe',
    family: 'clonezilla',
    artifact_type: 'menu',
    original_url: 'https://boot.netboot.xyz/clonezilla.ipxe',
  });
  assert.equal(derivarUrlIndicePadre(codexIpxe), 'https://boot.netboot.xyz/clonezilla.ipxe');
  assert.equal(clasificarCategoriaRecurso(codexIpxe), 'netboot-menus');

  const itemsIpxe = parseIpxeMenuScript(
    `#!ipxe
set os Clonezilla
iseq \${os_arch} amd64 && item /debian-squash/releases/download/3.3.3-37-0790c10c/ \${space} Clonezilla 3.3.3-37 Stable ||
iseq \${os_arch} amd64 && item /ubuntu-squash/releases/download/20261126-stonking-e29c1458/ \${space} Clonezilla 20261126-Stonking Stable ||
kernel \${url}vmlinuz boot=live
initrd \${url}initrd
`,
    'https://boot.netboot.xyz/clonezilla.ipxe',
  );
  assert.ok(itemsIpxe.length >= 2);
  assert.ok(
    itemsIpxe.some((i) =>
      i.original_url.includes('https://github.com/netbootxyz/debian-squash/releases/download/3.3.3-37-0790c10c/filesystem.squashfs'),
    ),
  );

  // 2. SourceForge -> deriva canal RSS oficial del proyecto
  const codexSf = crearEntrada({
    id: 'supergrub-tool',
    family: 'supergrub',
    original_url: 'https://sourceforge.net/projects/supergrub2/files/2.06s4/super_grub2_disk_2.06s4.iso/download',
  });
  assert.equal(derivarUrlIndicePadre(codexSf), 'https://sourceforge.net/projects/supergrub2/rss');
  assert.equal(clasificarCategoriaRecurso(codexSf), 'rescue-tools');

  // 3. Categorización diversa: BSD, Servers/Routers, Tools, Windows/macOS, Linux
  assert.equal(clasificarCategoriaRecurso(crearEntrada({ family: 'openbsd', original_url: 'https://cdn.openbsd.org/pub/OpenBSD/8.0/amd64/bsd.rd' })), 'bsd-alt');
  assert.equal(clasificarCategoriaRecurso(crearEntrada({ family: 'proxmox', original_url: 'https://enterprise.proxmox.com/iso/proxmox-ve_9.2-1.iso' })), 'servers-routers');
  assert.equal(clasificarCategoriaRecurso(crearEntrada({ family: 'windows', original_url: 'https://www.microsoft.com/en-us/software-download/windows11' })), 'windows-macos');
  assert.equal(clasificarCategoriaRecurso(crearEntrada({ family: 'kali', original_url: 'https://cdimage.kali.org/current/kali.iso' })), 'linux-distros');

  // 4. Lista blanca de publicadores diversos (Kali, NixOS, www. apex) sin fugas entre dominios
  const hostsKali = construirAnfitrionesCatalogo(
    crearEntrada({ family: 'kali', original_url: 'https://cdimage.kali.org/current/kali.iso' }),
  );
  assert.ok(hostsKali.includes('*.kali.download'));
  assert.ok(!hostsKali.includes('download.fedoraproject.org'));

  const hostsVentoy = construirAnfitrionesCatalogo(
    crearEntrada({ family: 'ventoy', artifact_type: 'manifest', original_url: 'https://www.ventoy.net/en/download.html' }),
  );
  assert.ok(hostsVentoy.includes('ventoy.net'));
  assert.ok(hostsVentoy.includes('github.com'));

  // 5. Reparto rotativo por familia (intercalarPorFamilia): evita 50 Fedoras seguidas
  const listaDesbalanceada = [
    ...Array.from({ length: 10 }, (_, i) => crearEntrada({ id: `fed-${i}`, family: 'fedora' })),
    crearEntrada({ id: 'arch-1', family: 'arch' }),
    crearEntrada({ id: 'clonezilla-1', family: 'clonezilla' }),
    crearEntrada({ id: 'openbsd-1', family: 'openbsd' }),
    crearEntrada({ id: 'proxmox-1', family: 'proxmox' }),
  ];
  const intercaladas = intercalarPorFamilia(listaDesbalanceada);
  const familiasPrimeras5 = new Set(intercaladas.slice(0, 5).map((e) => e.family));
  assert.equal(familiasPrimeras5.size, 5);
});

test('proposal valida, deduplica y fusiona propuestas semanales aux-catalog-v8 preservando P/CDE y bloqueando URLs inseguras', () => {
  // Validación estricta de URLs públicas en propuestas
  assert.equal(validarUrlPublicaPropuesta('https://dl-cdn.alpinelinux.org/alpine.iso').ok, true);
  assert.equal(validarUrlPublicaPropuesta('http://127.0.0.1/evil.iso').ok, false);
  assert.equal(validarUrlPublicaPropuesta('https://localhost/evil.iso').ok, false);
  assert.equal(validarUrlPublicaPropuesta('https://user:pass@cdimage.debian.org/a.iso').ok, false);
  assert.equal(validarUrlPublicaPropuesta('https://cdimage.debian.org:8443/a.iso').ok, false);
  assert.equal(validarUrlPublicaPropuesta('javascript:alert(1)').ok, false);

  const entradasBase: CatalogEntry[] = [
    {
      id: 'alpine-netboot-x86_64',
      name: 'Alpine Netboot x86_64',
      family: 'alpine',
      release: '3.24.4',
      architecture: 'x86_64',
      kind: 'netboot',
      download_class: 'light',
      artifact_type: 'tarball',
      original_url: 'https://dl-cdn.alpinelinux.org/alpine/v3.24/alpine-netboot-3.24.4-x86_64.tar.gz',
      source_index: '',
      sha256: '',
      checksum_source: '',
      size_bytes: 0,
      priority: '5',
      policy: 'E95',
      availability: 0,
      state: 0,
      known_mask: 0,
      identity: 'old-alpine',
      has_recipe: false,
      audit: {
        status: 'not-checked',
        verified: false,
        http_status: null,
        checked_at: '',
        integrity: 'unverified',
        boot_test: 'not-tested',
      },
    },
    {
      id: 'preserved-unlisted-entry',
      name: 'Unlisted Resource',
      family: 'freebsd',
      release: '14.2',
      architecture: 'x86_64',
      kind: 'install',
      download_class: 'light',
      artifact_type: 'iso',
      original_url: 'https://download.freebsd.org/releases/ISO-IMAGES/14.2/FreeBSD-14.2.iso',
      source_index: '',
      sha256: '',
      checksum_source: '',
      size_bytes: 0,
      priority: '0',
      policy: 'E15',
      availability: 0,
      state: 0,
      known_mask: 0,
      identity: 'keep-me',
      has_recipe: false,
      audit: {
        status: 'not-checked',
        verified: false,
        http_status: null,
        checked_at: '',
        integrity: 'unverified',
        boot_test: 'not-tested',
      },
    },
  ];

  const propuestaSimulada = {
    schema: 'aux-catalog-v8',
    updated_at: '2026-12-12T21:41:30Z',
    metadata: {
      version: '8.1-beta.1-weekly-proposal',
      Timestamp: '2026-12-12',
      'Author & Credits': 'https://www.alawise.es/1-s',
      note: 'Test weekly proposal',
    },
    entries: [
      // Actualiza entrada existente (debe preservar priority='5' y policy='E95')
      {
        id: 'alpine-netboot-x86_64',
        family: 'alpine',
        release: '3.25.0',
        architecture: 'x86_64',
        original_url: 'https://dl-cdn.alpinelinux.org/alpine/v3.25/alpine-netboot-3.25.0-x86_64.tar.gz',
        size_bytes: 417439826,
        sha256: 'a'.repeat(64),
        policy: 'E04',
        priority: '0',
        resolved: true,
      },
      // Duplicado por misma URL que alpine-netboot-x86_64 -> debe deduplicarse
      {
        id: 'alpine-dup-stale-id',
        family: 'alpine',
        release: '3.25.0',
        architecture: 'x86_64',
        original_url: 'https://dl-cdn.alpinelinux.org/alpine/v3.25/alpine-netboot-3.25.0-x86_64.tar.gz',
        size_bytes: 417439826,
      },
      // Nueva entrada con SHA-256 en provenance.reported.sha256 y http_verified=true
      {
        id: 'debian-edu-testing',
        family: 'debian',
        release: 'testing',
        architecture: 'x86_64',
        original_url: 'https://cdimage.debian.org/cdimage/weekly-builds/amd64/iso-cd/debian-edu.iso',
        size_bytes: 999292928,
        provenance: {
          sweep_date: '2026-12-05',
          reported: {
            http_verified: true,
            sha256: 'b'.repeat(64),
          },
        },
      },
      // Entradas inseguras -> deben descartarse en skipped
      {
        id: 'unsafe-loopback',
        family: 'evil',
        original_url: 'http://127.0.0.1/secret.iso',
      },
      {
        id: '__proto__',
        family: 'evil',
        original_url: 'https://cdimage.debian.org/ok.iso',
      },
    ],
  };

  const resultado = fusionarPropuestaSemanal(entradasBase, [], propuestaSimulada);
  assert.equal(resultado.updated.length, 1);
  assert.equal(resultado.added.length, 1);
  assert.equal(resultado.deduped_ids.length, 1);
  assert.equal(resultado.skipped.length, 2);
  assert.equal(resultado.merged_entries.length, 3); // 2 originales preservadas + 1 nueva

  const alpineAct = resultado.merged_entries.find((e) => e.id === 'alpine-netboot-x86_64')!;
  assert.equal(alpineAct.release, '3.25.0');
  assert.equal(alpineAct.priority, '5'); // Preservada
  assert.equal(alpineAct.policy, 'E95'); // Preservada
  assert.equal(alpineAct.sha256, 'a'.repeat(64));
  assert.equal(alpineAct.availability & 4, 4);

  const debianNueva = resultado.merged_entries.find((e) => e.id === 'debian-edu-testing')!;
  assert.equal(debianNueva.sha256, 'b'.repeat(64));
  assert.equal(debianNueva.audit.verified, true);
  assert.equal(debianNueva.availability, 4);

  // La entrada no listada en la propuesta sigue intacta
  assert.ok(resultado.merged_entries.some((e) => e.id === 'preserved-unlisted-entry'));

  // Rechaza esquemas inválidos
  assert.throws(() => fusionarPropuestaSemanal(entradasBase, [], { schema: 'other-v1', entries: [] }), /Unsupported/);
});

test('edition resuelve modo standalone para aux.ask-jeeves.pro y genera plantillas de despliegue válidas', () => {
  assert.equal(PHAROS_ASK_JEEVES.dominio, 'aux.ask-jeeves.pro');
  assert.equal(PHAROS_ASK_JEEVES.origen, 'https://aux.ask-jeeves.pro');

  // Parámetro explícito ?mode tiene máxima prioridad
  assert.equal(resolverModoEdicionInicial('aux.ask-jeeves.pro', '?mode=suite', 'standalone', 'standalone'), 'suite');
  assert.equal(resolverModoEdicionInicial('aux.1-s.es', '?mode=standalone', 'suite', 'suite'), 'standalone');

  // Dominios de producción sin ?mode ni preferencia guardada
  assert.equal(resolverModoEdicionInicial('aux.ask-jeeves.pro', '', undefined, null), 'standalone');
  assert.equal(resolverModoEdicionInicial('aux.1-s.es', '', undefined, null), 'suite');

  // Preferencia guardada del operador respetada
  assert.equal(resolverModoEdicionInicial('localhost', '', 'standalone', 'suite'), 'suite');
  assert.equal(resolverModoEdicionInicial('localhost', '', 'suite', 'standalone'), 'standalone');

  // Plantillas de despliegue incluyen dominio, puerto y modo independiente
  const plantillas = construirPlantillasDespliegue('8.1-beta.1', 3000);
  assert.match(plantillas.caddyfile, /aux\.ask-jeeves\.pro/);
  assert.match(plantillas.caddyfile, /reverse_proxy 127\.0\.0\.1:3000/);
  assert.match(plantillas.nginx, /server_name aux\.ask-jeeves\.pro;/);
  assert.match(plantillas.nginx, /listen \[::\]:443 ssl http2;/);
  assert.match(plantillas.systemd, /Environment=PUBLIC_CRAWLER_ORIGIN=https:\/\/aux\.ask-jeeves\.pro/);
  assert.match(plantillas.comandosBuild, /VITE_AUX_EDITION=standalone/);
});

test('aiCatalog pre-selecciona candidatos reales en ES/EN y descarta entry_ids inventados', () => {
  const catalogoDisco = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'src/data/catalog.json'), 'utf-8'),
  ) as CatalogBundle;

  // Consulta en español sobre rescate y clonado x86_64
  const candidatosRescate = buscarCandidatosCatalogo(
    catalogoDisco.entries,
    'herramientas de rescate y clonado para x86_64',
    'all',
    'x86_64',
    12,
  );
  assert.ok(candidatosRescate.length > 0 && candidatosRescate.length <= 12);
  assert.ok(
    candidatosRescate.some((c) => c.family.includes('clonezilla') || c.family.includes('systemrescue') || c.family.includes('gparted')),
  );

  // Validación estricta: solo conserva IDs existentes en el catálogo y descarta los inventados
  const mapaReal = new Map(catalogoDisco.entries.map((e) => [e.id, e]));
  const idReal = candidatosRescate[0].id;
  const saneado = sanearRecomendacionesIa(
    {
      answer: 'Recomendación basada en el catálogo AUX.',
      recommendations: [
        {
          entry_id: idReal,
          reason: 'Imagen verificada de rescate.',
          fit_role: 'Rescue ISO',
          crawl_action: 'Run C:2 crawl',
        },
        {
          entry_id: 'fake-hallucinated-distro-9999',
          reason: 'Should be stripped by server validation',
          fit_role: 'Fake',
          crawl_action: 'None',
        },
      ],
      suggested_filters: {
        category: 'rescue-tools',
        family: candidatosRescate[0].family,
        search_query: 'rescue',
      },
    },
    mapaReal,
  );

  assert.equal(saneado.recommendations.length, 1);
  assert.equal(saneado.recommendations[0].entry_id, idReal);
  assert.equal(saneado.recommendations[0].original_url, candidatosRescate[0].original_url);
  assert.equal(saneado.suggested_filters.category, 'rescue-tools');

  // iPXE Cookmaster IA: valida recetas seguras y bloquea metacaracteres / loopback
  const recetaSegura = sanearRecetaCookmasterIa(
    {
      id: 'cook-debian-testing-amd64',
      title: 'Debian Testing Netboot',
      family: 'debian',
      release: 'testing',
      architecture: 'x86_64',
      boot_mode: 'kernel-initrd',
      kernel_url: 'https://deb.debian.org/debian/dists/testing/main/installer-amd64/current/images/netboot/debian-installer/amd64/linux',
      initrd_url: 'https://deb.debian.org/debian/dists/testing/main/installer-amd64/current/images/netboot/debian-installer/amd64/initrd.gz',
      kernel_args: 'initrd=initrd.gz ip=dhcp',
      notes: 'Cooked for testing',
      source_entry_id: idReal,
    },
    mapaReal,
  );
  assert.ok(recetaSegura);
  assert.match(recetaSegura!.commands, /^#!ipxe\nkernel https:\/\/deb\.debian\.org/);

  const recetaConInyeccion = sanearRecetaCookmasterIa(
    {
      id: 'bad-recipe',
      title: 'Bad',
      family: 'debian',
      release: '13',
      architecture: 'x86_64',
      boot_mode: 'kernel-initrd',
      kernel_url: 'https://deb.debian.org/linux',
      initrd_url: 'https://deb.debian.org/initrd.gz',
      kernel_args: 'ip=dhcp; rm -rf /',
      notes: '',
      source_entry_id: '',
    },
    mapaReal,
  );
  assert.equal(recetaConInyeccion, null);

  const recetaLoopback = sanearRecetaCookmasterIa(
    {
      id: 'bad-loopback',
      title: 'Loopback',
      family: 'debian',
      release: '13',
      architecture: 'x86_64',
      boot_mode: 'chain-menu',
      kernel_url: 'http://127.0.0.1/evil.ipxe',
      initrd_url: '',
      kernel_args: '',
      notes: '',
      source_entry_id: '',
    },
    mapaReal,
  );
  assert.equal(recetaLoopback, null);
});

test('aux.config.json documenta todos los bloques operativos (incluido model_catalog v0.1.7), coincide con PHAROS_ASK_JEEVES y no contiene secretos', () => {
  const textoConfig = fs.readFileSync(path.resolve(process.cwd(), 'aux.config.json'), 'utf-8');
  const configDisco = JSON.parse(textoConfig) as Record<string, unknown>;

  const bloquesRequeridos = [
    'edition',
    'server',
    'crawler',
    'ai_engine',
    'model_catalog',
    'security',
    'registry',
    'storage_keys',
    'deploy',
  ];
  for (const bloque of bloquesRequeridos) {
    const seccion = configDisco[bloque] as Record<string, unknown> | undefined;
    assert.ok(seccion && typeof seccion === 'object', `Falta el bloque "${bloque}" en aux.config.json`);
    assert.ok(
      seccion._docs && typeof seccion._docs === 'object' && Object.keys(seccion._docs as object).length >= 5,
      `El bloque "${bloque}" debe incluir _docs detallados para cada parámetro`,
    );
  }

  const edicion = configDisco.edition as Record<string, unknown>;
  assert.equal(edicion.domain, PHAROS_ASK_JEEVES.dominio);
  assert.equal(edicion.public_origin, PHAROS_ASK_JEEVES.origen);
  assert.equal(edicion.service_id, PHAROS_ASK_JEEVES.identificadorServicio);

  const serverConfig = configDisco.server as Record<string, unknown>;
  assert.equal(serverConfig.json_body_limit, '16mb');

  const crawlerConfig = configDisco.crawler as Record<string, unknown>;
  assert.equal(crawlerConfig.max_response_bytes, 16777216);
  assert.equal(crawlerConfig.api_catalog_max_limit, 1000);
  assert.equal(crawlerConfig.max_proposal_entries, 25000);
  assert.equal(crawlerConfig.max_proposal_file_bytes, 33554432);
  assert.equal(crawlerConfig.ui_initial_visible_rows, 100);
  assert.equal(crawlerConfig.ui_rows_page_step, 250);
  assert.equal(crawlerConfig.range_probe_bytes, 511);
  assert.equal(crawlerConfig.checksum_suffix_probe_limit, 4);
  assert.equal(crawlerConfig.deep_verify_variant_limit, 3);
  assert.equal(crawlerConfig.max_catalog_search_chars, 120);
  assert.ok(LIMES_ENTRADAS_PROPUESTA >= 7000 && LIMES_ENTRADAS_PROPUESTA === 25000);
  assert.ok(LIMES_BYTES_PROPUESTA >= 16 * 1024 * 1024 && LIMES_BYTES_PROPUESTA === 33554432);

  const storageKeys = configDisco.storage_keys as Record<string, unknown>;
  assert.equal(storageKeys.ai_preferences, 'aux81_ai_preferences_v1');

  const aiConfig = configDisco.ai_engine as Record<string, unknown>;
  assert.equal(aiConfig.api_key_env_var, 'GEMINI_API_KEY');
  assert.equal(aiConfig.request_timeout_ms, 45000);
  assert.equal(aiConfig.min_query_chars, 2);
  assert.equal(aiConfig.max_architecture_chars, 24);
  assert.equal(aiConfig.max_candidates, 60);
  assert.equal(aiConfig.max_recommendations, 12);
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(textoConfig), 'aux.config.json no debe incluir claves API reales');

  // Verifica catálogo ask-jeeves.pro v0.1.7 (6 modelos embebidos 1wise + 7 familias Origin API + service_policy)
  const modelCatalog = configDisco.model_catalog as {
    version: string;
    default_profile: string;
    min_context_tokens: number;
    max_context_tokens_cap: number;
    min_output_tokens: number;
    default_max_output_tokens: number;
    max_output_tokens_cap: number;
    anthropic_api_version: string;
    exact_model_id_pattern: string;
    service_policy: {
      _docs: Record<string, string>;
      offered_by_project: string;
      project_funds_external_api: boolean;
      project_key_allowed_for_origin_api: boolean;
      origin_api_opt_in_required: boolean;
      origin_api_key_owner: string;
      origin_api_execution_modes: string[];
      client_curl_builder_enabled: boolean;
      client_response_import_enabled: boolean;
      browser_key_input_enabled: boolean;
      applies_to_projects: string[];
    };
    local_models: Array<{ id: string }>;
    api_providers: Array<{
      id: string;
      name: string;
      provider: string;
      protocol: 'gemini-interactions' | 'openai-compatible' | 'anthropic-messages';
      catalog_url: string;
      api_base_url: string;
      default_model: string;
      available_models: string[];
      api_key_env_var: string;
      active: boolean;
      own_key_only: boolean;
    }>;
  };
  assert.equal(modelCatalog.version, '0.1.7');
  assert.equal(modelCatalog.default_profile, 'local');
  assert.equal(modelCatalog.min_context_tokens, 1024);
  assert.equal(modelCatalog.max_context_tokens_cap, 2000000);
  assert.equal(modelCatalog.min_output_tokens, 128);
  assert.equal(modelCatalog.default_max_output_tokens, 2048);
  assert.equal(modelCatalog.max_output_tokens_cap, 16384);
  assert.equal(modelCatalog.anthropic_api_version, '2023-06-01');
  assert.ok(new RegExp(modelCatalog.exact_model_id_pattern).test('gpt-4o-mini'));
  assert.equal(modelCatalog.service_policy.offered_by_project, 'local_only');
  assert.equal(modelCatalog.service_policy.project_funds_external_api, false);
  assert.equal(modelCatalog.service_policy.project_key_allowed_for_origin_api, false);
  assert.equal(modelCatalog.service_policy.origin_api_opt_in_required, true);
  assert.equal(modelCatalog.service_policy.origin_api_key_owner, 'participant');
  assert.ok(modelCatalog.service_policy.origin_api_execution_modes.includes('client_curl'));
  assert.equal(modelCatalog.service_policy.client_curl_builder_enabled, true);
  assert.equal(modelCatalog.service_policy.client_response_import_enabled, true);
  assert.equal(modelCatalog.service_policy.browser_key_input_enabled, false);
  assert.ok(modelCatalog.service_policy.applies_to_projects.includes('aux'));
  assert.ok(Object.keys(modelCatalog.service_policy._docs).length >= 8);
  assert.equal(modelCatalog.local_models.length, 6);
  assert.deepEqual(
    modelCatalog.local_models.map((m) => m.id),
    [
      'gemma-3-12b-it',
      'qwen3-4b',
      'deepseek-r1-distill-qwen-7b',
      'ministral-3-8b',
      'gpt-oss-20b',
      'llama-3.1-8b-instruct',
    ],
  );
  assert.equal(modelCatalog.api_providers.length, 7);
  assert.deepEqual(
    modelCatalog.api_providers.map((p) => p.id),
    ['gpt', 'gemini', 'grok', 'claude', 'mistral', 'deepseek', 'qwen'],
  );
  assert.ok(modelCatalog.api_providers.every((p) => p.own_key_only === true));
  assert.ok(
    modelCatalog.api_providers.every(
      (p) => Array.isArray(p.available_models) && p.available_models.length >= 2 && p.available_models.includes(p.default_model),
    ),
  );

  // Constructor client-side curl para los 3 protocolos Origin API + local 1wise
  const provGpt = modelCatalog.api_providers.find((p) => p.id === 'gpt')!;
  const provClaude = modelCatalog.api_providers.find((p) => p.id === 'claude')!;
  const provGemini = modelCatalog.api_providers.find((p) => p.id === 'gemini')!;

  const curlGpt = construirComandoCurlCliente({
    profile: 'proveedor',
    mode: 'crawler-url',
    query: 'alpine',
    category: 'all',
    architecture: 'x86_64',
    model: provGpt.default_model,
    maxOutputTokens: 512,
    systemInstruction: 'sys',
    inputJson: '{"user_query":"alpine"}',
    publicOrigin: 'https://aux.ask-jeeves.pro',
    anthropicApiVersion: '2023-06-01',
    geminiRestPathTemplate: '/v1beta/models/{model}:generateContent',
    provider: provGpt,
  });
  assert.match(curlGpt.curlCommand, /Authorization: Bearer \$\{OPENAI_API_KEY\}/);
  assert.match(curlGpt.curlCommand, /https:\/\/api\.openai\.com\/v1\/chat\/completions/);

  const curlClaude = construirComandoCurlCliente({
    profile: 'proveedor',
    mode: 'crawler-url',
    query: 'alpine',
    category: 'all',
    architecture: 'x86_64',
    model: provClaude.default_model,
    maxOutputTokens: 512,
    systemInstruction: 'sys',
    inputJson: '{"user_query":"alpine"}',
    publicOrigin: 'https://aux.ask-jeeves.pro',
    anthropicApiVersion: '2023-06-01',
    geminiRestPathTemplate: '/v1beta/models/{model}:generateContent',
    provider: provClaude,
  });
  assert.match(curlClaude.curlCommand, /x-api-key: \$\{ANTHROPIC_API_KEY\}/);
  assert.match(curlClaude.curlCommand, /anthropic-version: 2023-06-01/);

  const curlGemini = construirComandoCurlCliente({
    profile: 'proveedor',
    mode: 'crawler-url',
    query: 'alpine',
    category: 'all',
    architecture: 'x86_64',
    model: provGemini.default_model,
    maxOutputTokens: 512,
    systemInstruction: 'sys',
    inputJson: '{"user_query":"alpine"}',
    publicOrigin: 'https://aux.ask-jeeves.pro',
    anthropicApiVersion: '2023-06-01',
    geminiRestPathTemplate: '/v1beta/models/{model}:generateContent',
    provider: provGemini,
  });
  assert.match(curlGemini.curlCommand, /x-goog-api-key: \$\{GEMINI_API_KEY\}/);
  assert.match(curlGemini.curlCommand, /:generateContent/);

  // Snippets de cliente en los 4 lenguajes (curl, HTML/JS, PHP, Java) con ajuste fino
  const snippetsCliente = construirSnippetsCliente({
    profile: 'proveedor',
    mode: 'crawler-url',
    query: 'alpine',
    category: 'all',
    architecture: 'x86_64',
    model: provGpt.default_model,
    maxOutputTokens: 512,
    temperature: 0.35,
    topP: 0.9,
    customInstruction: 'Prefer arm64 netboot images',
    systemInstruction: 'sys',
    inputJson: '{"user_query":"alpine"}',
    publicOrigin: 'https://aux.ask-jeeves.pro',
    anthropicApiVersion: '2023-06-01',
    geminiRestPathTemplate: '/v1beta/models/{model}:generateContent',
    provider: provGpt,
  });
  assert.match(snippetsCliente.snippets.html, /^<!DOCTYPE html>/);
  assert.match(snippetsCliente.snippets.html, /id="run-btn"/);
  assert.match(snippetsCliente.snippets.html, /fetch\('https:\/\/api\.openai\.com\/v1\/chat\/completions'/);
  assert.match(snippetsCliente.snippets.php, /curl_init\('https:\/\/api\.openai\.com\/v1\/chat\/completions'\)/);
  assert.match(snippetsCliente.snippets.java, /HttpClient\.newHttpClient\(\)/);
  assert.match(snippetsCliente.snippets.curl, /Authorization: Bearer \$\{OPENAI_API_KEY\}/);
  assert.match(snippetsCliente.snippets.html, /"temperature": 0\.35/);
  assert.match(snippetsCliente.snippets.php, /"top_p": 0\.9/);
  assert.match(snippetsCliente.snippets.java, /Prefer arm64 netboot images/);

  // Desenvoltura de salidas crudas de proveedores (OpenAI, Claude, Gemini)
  assert.equal(
    extraerTextoDeRespuestaProveedor(JSON.stringify({ choices: [{ message: { content: '{"answer":"oai"}' } }] })),
    '{"answer":"oai"}',
  );
  assert.equal(
    extraerTextoDeRespuestaProveedor(JSON.stringify({ content: [{ type: 'text', text: '{"answer":"claude"}' }] })),
    '{"answer":"claude"}',
  );
  assert.equal(
    extraerTextoDeRespuestaProveedor(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"answer":"gem"}' }] } }] }),
    ),
    '{"answer":"gem"}',
  );

  // Extracción resiliente de JSON con <think> y bloques markdown
  const extraido = extraerJsonDeTextoIa(
    '<think>reasoning...</think>\n```json\n{"answer":"ok","recommendations":[]}\n```',
  );
  assert.equal(extraido.answer, 'ok');

  const plantillas = construirPlantillasDespliegue('8.1-beta.1');
  assert.ok(plantillas.auxConfigJson.includes('"domain": "aux.ask-jeeves.pro"'));

  // Registro compartido de crawls y menús iPXE: registra AUX/1wise y bloquea tráfico pagado por el cliente
  const registryCfg = configDisco.registry as PoliticaRegistroAux;
  assert.equal(registryCfg.enabled, true);
  assert.equal(registryCfg.record_crawls, true);
  assert.equal(registryCfg.record_ipxe_menus, true);
  assert.equal(registryCfg.record_client_paid_api, false);

  assert.deepEqual(debeRegistrarOperacion('service', 'crawl', registryCfg), { permitido: true, motivo: 'ok' });
  assert.deepEqual(debeRegistrarOperacion('service', 'menu', registryCfg), { permitido: true, motivo: 'ok' });
  assert.deepEqual(debeRegistrarOperacion('client', 'crawl', registryCfg), {
    permitido: false,
    motivo: 'client_paid_private',
  });
  assert.deepEqual(debeRegistrarOperacion('client', 'menu', registryCfg), {
    permitido: false,
    motivo: 'client_paid_private',
  });

  let tab = crearTabulariumVacio(registryCfg);
  tab = anexarRegistroCrawl(tab, {
    kind: 'catalog-sweep',
    target_id: 'debian-testing-amd64',
    family: 'debian',
    level: 2,
    status: 'reachable',
    http_status: 200,
    url: 'https://cdimage.debian.org/debian.iso',
    discovered_variants: 3,
    summary: 'Reachable with 3 sibling variants.',
  });
  tab = anexarRegistroMenu(tab, {
    recipe_id: 'cook-debian-testing',
    title: 'Debian Testing Netboot',
    family: 'debian',
    release: 'testing',
    architecture: 'x86_64',
    boot_mode: 'kernel-initrd',
    commands: '#!ipxe\nkernel https://deb.debian.org/linux\nboot',
    source_entry_id: 'debian-testing-amd64',
    model: 'gemma-3-12b-it',
    origin: 'aux-local-ai',
  });
  assert.equal(tab.totals.crawls, 1);
  assert.equal(tab.totals.menus, 1);
});
