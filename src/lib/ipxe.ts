/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Compilador Estructurado iPXE y Evidencia de Arranque
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Valida recetas netboot estructuradas (bloqueando metacaracteres de shell
 *   y saltos de línea para evitar inyección iPXE), compila menús limpios
 *   `components.ipxe` con procedencia explícita y construye registros de
 *   evidencia `aux-boot-evidence-v1` para atestiguar el bit S:8 (Login).
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - custos (latín): bloqueo de metacaracteres y caracteres de control.
 *   - veritas (latín): atestación de arranque hasta login con huella SHA-256.
 *   - origo (latín): URL de procedencia preservada en el menú compilado.
 *   - kryptos (griego): validación estricta de digest SHA-256 de registro privado.
 * ============================================================================
 */

import type { AuxRecipe, BootEvidence } from '../types/aux';

/** Entrada del formulario para redactar una nueva receta iPXE estructurada. */
export interface CustomIpxeInput {
  id: string;
  title: string;
  family: string;
  release: string;
  architecture: string;
  kernelUrl: string;
  initrdUrl: string;
  kernelArgs: string;
  procedureUrl: string;
  notes: string;
}

/** Metacaracteres de shell y caracteres de control prohibidos en argumentos iPXE. */
const CUSTOS_METACARACTERES_RE = /[;&|`$<>\\\r\n]/;

/** Expresión para detectar saltos de línea en campos de una sola línea. */
const CUSTOS_SALTO_LINEA_RE = /[\r\n]/;

/**
 * Valida una receta iPXE personalizada antes de añadirla al compilador de menú.
 */
export function validateCustomIpxeRecipe(entrada: CustomIpxeInput): string[] {
  const errores: string[] = [];

  if (!/^[a-z0-9][a-z0-9-]{2,48}$/.test(entrada.id.trim())) {
    errores.push('Recipe ID must be 3-49 lowercase alphanumeric/hyphen characters.');
  }
  if (!entrada.title.trim() || CUSTOS_SALTO_LINEA_RE.test(entrada.title)) {
    errores.push('Recipe title is required and must be a single line.');
  }
  if (!entrada.family.trim() || !entrada.release.trim()) {
    errores.push('Distribution family and release version are required.');
  }

  for (const [etiqueta, urlCruda] of [
    ['Kernel URL', entrada.kernelUrl],
    ['Initrd URL', entrada.initrdUrl],
  ] as const) {
    if (CUSTOS_SALTO_LINEA_RE.test(urlCruda)) {
      errores.push(`${etiqueta} cannot contain line breaks.`);
      continue;
    }
    try {
      const urlAnalizada = new URL(urlCruda.trim());
      if (urlAnalizada.protocol !== 'https:' && urlAnalizada.protocol !== 'http:') {
        errores.push(`${etiqueta} must use https:// or http://.`);
      }
    } catch {
      errores.push(`${etiqueta} must be a valid absolute URL.`);
    }
  }

  if (CUSTOS_METACARACTERES_RE.test(entrada.kernelArgs)) {
    errores.push('Kernel arguments cannot contain shell metacharacters (;&|`$<>\\) or newlines. AUX recipes use structured boot data only.');
  }

  return errores;
}

/**
 * Construye una receta `AuxRecipe` estructurada. La aprobación en el banco
 * compila `components.ipxe`, pero nunca certifica el bit `S:8 Login` sin
 * evidencia real de arranque.
 */
export function buildStructuredIpxeRecipe(entrada: CustomIpxeInput): AuxRecipe {
  const urlKernel = entrada.kernelUrl.trim();
  const urlInitrd = entrada.initrdUrl.trim();
  const nombreInitrd = urlInitrd.split('/').pop() || 'initrd.img';
  const argumentosKernel = entrada.kernelArgs.trim() || `initrd=${nombreInitrd} ip=dhcp`;

  const comandosIpxe = [
    '#!ipxe',
    `kernel ${urlKernel} ${argumentosKernel}`,
    `initrd ${urlInitrd}`,
    'boot',
  ].join('\n');

  return {
    id: entrada.id.trim(),
    title: entrada.title.trim(),
    family: entrada.family.trim().toLowerCase(),
    release: entrada.release.trim(),
    architecture: entrada.architecture.trim() || 'x86_64',
    method: 'ipxe',
    menu_ready: true,
    boot_test: 'not-tested',
    notes:
      entrada.notes.trim() ||
      'Structured recipe drafted in AUX workbench. Approval compiles components.ipxe but never certifies S:8 Login without real boot evidence.',
    commands: comandosIpxe,
    original_url: urlKernel,
    procedure_url: entrada.procedureUrl.trim() || undefined,
    url_verified: false,
    checked_at: new Date().toISOString(),
    custom: true,
  };
}

/**
 * Compila el archivo `components.ipxe` con todas las recetas aprobadas,
 * indicando de forma honesta si cada una posee verificación hasta login
 * (`[login-verified]`) o solo metadatos HTTP (`[http-metadata-only]`).
 */
export function generateComponentsIpxe(recetas: AuxRecipe[], version: string): string {
  const recetasAprobadas = recetas.filter((r) => r.method === 'ipxe' && r.menu_ready && r.commands);
  const lineas: string[] = [
    '#!ipxe',
    `# AUX ${version} — Approved Component Netboot Menu (components.ipxe)`,
    '# Provenance-preserved structured recipes. Menu inclusion does not attest S:8 Login.',
    '',
    ':aux_components',
    `menu AUX ${version} — Component Netboot Recipes (${recetasAprobadas.length} approved)`,
  ];

  if (recetasAprobadas.length === 0) {
    lineas.push('item --gap No approved iPXE recipes enabled.');
  } else {
    for (const receta of recetasAprobadas) {
      const marcaVeritas = receta.boot_test === 'login-reached' ? '[login-verified]' : '[http-metadata-only]';
      lineas.push(`item ${receta.id} ${receta.title} (${receta.release} · ${receta.architecture}) ${marcaVeritas}`);
    }
  }
  lineas.push('item back Return to main AUX menu');
  lineas.push('choose --default back selected && goto ${selected}');
  lineas.push('');

  for (const receta of recetasAprobadas) {
    const cuerpoComandos = (receta.commands || '')
      .split('\n')
      .filter((linea) => linea.trim() !== '#!ipxe' && linea.trim() !== '');
    lineas.push(`:${receta.id}`);
    lineas.push(`echo Booting ${receta.title} (${receta.family} ${receta.release} ${receta.architecture})...`);
    if (receta.original_url) {
      lineas.push(`echo Provenance: ${receta.original_url}`);
    }
    lineas.push(...cuerpoComandos);
    lineas.push('');
  }

  lineas.push(':back');
  lineas.push('chain menu.ipxe || exit');
  return lineas.join('\n');
}

/**
 * Valida y construye una atestación de arranque `aux-boot-evidence-v1` (`veritas`)
 * exigiendo entorno de prueba explícito y huella SHA-256 de 64 hex del log privado.
 */
export function validateBootEvidence(entrada: {
  resource_id: string;
  identity: string;
  environment: string;
  firmware: 'UEFI' | 'BIOS' | 'UEFI + Secure Boot';
  log_sha256: string;
  operator_note?: string;
}): { evidence?: BootEvidence; errors: string[] } {
  const errores: string[] = [];
  if (!entrada.environment.trim()) {
    errores.push('Test environment is required (e.g. QEMU/KVM OVMF, ThinkPad X280 bare-metal).');
  }
  if (!/^[a-fA-F0-9]{64}$/.test(entrada.log_sha256.trim())) {
    errores.push('Private boot log SHA-256 hash must be exactly 64 hexadecimal characters.');
  }
  if (errores.length > 0) {
    return { errors: errores };
  }
  return {
    errors: [],
    evidence: {
      schema: 'aux-boot-evidence-v1',
      resource_id: entrada.resource_id,
      identity: entrada.identity || 'unhashed-reference',
      result: 'login-reached',
      recorded_at: new Date().toISOString(),
      environment: entrada.environment.trim(),
      firmware: entrada.firmware,
      log_sha256: entrada.log_sha256.trim().toLowerCase(),
      operator_note: entrada.operator_note?.trim() || undefined,
    },
  };
}
