/**
 * ============================================================================
 * AUX 8.0.1-beta.9 · PUNTO DE MONTAJE DEL CLIENTE REACT
 * ============================================================================
 * Timestamp        : 2026-11-28
 * Version          : 8.0.1-beta.9
 * Author & Credits : https://www.alawise.es/1-s
 * License          : CC BY-NC-SA 4.0 / SPDX-License-Identifier: Apache-2.0
 *
 * Propósito del módulo:
 *   Inicializa la raíz React 19 sobre el contenedor `#root` del documento HTML
 *   y carga la hoja de estilos principal con Tailwind CSS.
 *
 * Léxico 1wise (Castellano · Latín · Griego):
 *   - radixDom         (lat. raíz del DOM)    : nodo `#root` donde se monta la app
 * ============================================================================
 */

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const radixDom = document.getElementById('root');
if (!radixDom) {
  throw new Error('No se encontró el nodo raíz #root para montar AUX Control Center.');
}

createRoot(radixDom).render(<App />);
