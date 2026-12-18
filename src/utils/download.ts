/**
 * ============================================================================
 * Ask-Jeeves Crawler 2.0.0 — Utilidades de Exportación y Portapapeles en Navegador
 * ----------------------------------------------------------------------------
 * Timestamp: 2026-12-18 | Version: 2.0.0
 * Author & Credits: https://www.alawise.es/1-s
 * License: CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito:
 *   Exportación determinista de archivos de texto/JSON desde el cliente sin
 *   dependencias externas y copia segura al portapapeles.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - enlaceDescarga / contenido / tipoMime (castellano): elementos DOM de descarga.
 *   - chronos (griego): liberación diferida del objeto URL temporal.
 * ============================================================================
 */

/** Descarga un archivo de texto plano o script en el navegador y libera su Blob URL. */
export function downloadTextFile(
  nombreArchivo: string,
  contenido: string,
  tipoMime = 'text/plain;charset=utf-8',
): void {
  const paqueteBlob = new Blob([contenido], { type: tipoMime });
  const urlTemporal = URL.createObjectURL(paqueteBlob);
  const enlaceDescarga = document.createElement('a');
  enlaceDescarga.href = urlTemporal;
  enlaceDescarga.download = nombreArchivo;
  document.body.appendChild(enlaceDescarga);
  enlaceDescarga.click();
  enlaceDescarga.remove();
  // Liberación diferida para garantizar que la descarga haya iniciado en todos los navegadores
  setTimeout(() => URL.revokeObjectURL(urlTemporal), 1000);
}

/** Serializa un objeto como JSON legible con salto de línea final y lo descarga. */
export function downloadJsonFile(nombreArchivo: string, datos: unknown): void {
  downloadTextFile(nombreArchivo, `${JSON.stringify(datos, null, 2)}\n`, 'application/json;charset=utf-8');
}

/** Copia una cadena al portapapeles del sistema devolviendo `true` si tuvo éxito. */
export async function copyToClipboard(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
