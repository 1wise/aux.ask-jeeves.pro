# Ask-Jeeves Crawler · Barrido por lotes

18 de diciembre de 2026 · Crawler 2.0.0 · [AlaWise](https://www.alawise.es/1-s)

El ejecutor de Excalibur y la vista de barrido comparten la cola y las reglas de actualización. El proyecto 01 de Ask-Jeeves mantiene una copia de trabajo del catálogo. La copia de trabajo incluye 1.002 recursos de 161 familias, con 50 entradas i386. La fecha y las cifras de la sincronización inicial corresponden a esa instantánea.

## Trabajo desde la web

En la portada del rastreador, abrir **Catalog Sweep**. Para un recorrido completo, seleccionar **C:3 Verificar y ampliar**, mantener activadas las dos casillas y pulsar **Rastrear todo**. El número entre paréntesis incluye las variantes añadidas anteriormente. **Filtrados** recorre la selección completa, aunque solo esté visible la primera página. Los filtros aparecen bajo las pestañas.

| Nivel | Trabajo |
| --- | --- |
| C:0 | Simula la cola sin consultas a los editores ni cambios de auditoría. |
| C:1 | Comprueba cada enlace mediante HEAD. Si el servidor devuelve 405 o 501, solicita los primeros 512 bytes. |
| C:2 | Añade la consulta de índices y manifiestos SHA-256 cuando existen y están permitidos. Presenta variantes para revisión. |
| C:3 | Con las dos casillas activas, procesa todos los originales, elimina duplicados y comprueba en una segunda pasada los candidatos HTTPS. Incorpora las respuestas 2xx válidas para archivos, excluyendo páginas HTML. |

**Pausar** permite conservar el último bloque completo. **Reanudar** continúa desde ese punto en el mismo navegador y origen. El trabajo web requiere una pestaña abierta. Evitar dos barridos simultáneos en pestañas del mismo navegador. El punto de control se guarda en IndexedDB. El catálogo de trabajo usa almacenamiento local. La falta de cuota o el borrado de datos pueden impedir recuperar los cambios. Descargar **Informe** y **catalog.json** al concluir.

**Revisar incidencias** vuelve a consultar los originales con problemas o discrepancias de suma. El informe anterior se debe descargar antes de iniciar otro lote. La pestaña de fuentes conserva las 46 fuentes declaradas y las 71 ranuras del proyecto. **Consola rápida** mantiene la búsqueda limitada a cinco coincidencias, el cURL, los seis modelos, el historial y las recetas iPXE. Esta consola trabaja sobre la instantánea incluida. Para exportar los cambios de un barrido, utilizar el panel de lotes.

## Instalación independiente

La distribución contiene el código integrado de [1wise/aux.ask-jeeves.pro](https://github.com/1wise/aux.ask-jeeves.pro) y el bloqueo de dependencias.

En la raíz del proyecto, con Node.js 24 y npm, la comprobación local es

```bash
npm ci
npm run lint
npm test
npm run build
```

El servidor web se puede iniciar en la interfaz local con

```bash
NODE_ENV=production AUX_BIND_HOST=127.0.0.1 PORT=17300 npm start
```

El puerto debe estar libre. Si ya funciona la unidad de systemd, evitar iniciar una segunda copia. En Excalibur, seguir [la guía de despliegue](EXCALIBUR.md). En producción se incluyen las plantillas de Nginx y systemd en `deploy/`. Revisar el puerto, usuario, rutas TLS y permisos antes de activarlas. El servicio usa una identidad dinámica y escribe el registro bajo `/var/lib/aux-ask-jeeves/data/`. Un registro anterior permanece en su ubicación original. El servidor de desarrollo está pensado para una máquina de pruebas.

## Excalibur sin navegador

El ejecutor usa el catálogo indicado como entrada de confianza y no requiere arrancar Express ni invocar a ningún modelo. Desde el directorio del proyecto se puede ensayar una pausa tras dos bloques de 25 entradas.

```bash
npm run sweep -- --level 0 --out runs/ensayo --max-blocks 2
npm run sweep -- --out runs/ensayo --resume
```

La pausa intencionada devuelve código 2. El final normal devuelve 0, incluso si hay incidencias de enlaces. Un error de ejecución devuelve un código distinto de cero. La comprobación real con el catálogo incluido se inicia con

```bash
npm run sweep -- --level 3 --out runs/semana-01
```

Para un catálogo propio, agregar `--input /ruta/catalog.json`. La cuenta que ejecuta el lote debe poder leer el archivo y escribir en la carpeta de salida. Cada ejecución usa un directorio distinto. La opción `--no-expand` omite la incorporación automática. La interrupción con Ctrl+C o SIGTERM termina el bloque en curso antes de guardar el estado. Para reanudar, usar la misma entrada sin modificar y la misma carpeta.

```bash
npm run sweep -- --out runs/semana-01 --resume
```

Tras un apagado brusco puede permanecer un archivo `sweep.lock`. Antes de retirarlo, comprobar que ningún proceso sigue usando ese directorio. Para seguir trabajando sin cerrar la sesión del proceso, usar un servicio de usuario, tmux o una sesión persistente del servidor.

| Archivo de salida | Contenido |
| --- | --- |
| `checkpoint.json` | Cola, progreso, resultados y huella SHA-256 del archivo de entrada. Se reemplaza tras cada bloque completo. |
| `report.json` | Respuestas HTTP, avisos de índices, variantes rechazadas, altas y conflictos. |
| `catalog.json` | Catálogo candidato con las observaciones y altas. La simulación conserva los datos originales. |

Para la semana siguiente se puede usar la salida revisada como nueva entrada, sin alterar el fichero de producción.

```bash
npm run sweep -- --input runs/semana-01/catalog.json --level 3 --out runs/semana-02
```

## Criterios de revisión

- Un enlace roto pierde su marca de disponibilidad HTTP. Se conservan la referencia, la política, la prioridad, el tamaño anterior y la evidencia de arranque. Las altas empiezan sin prueba de arranque.
- Una diferencia con un SHA-256 fijado deja la entrada en revisión. Se conserva el valor anterior. Una cabecera correcta y un manifiesto publicado no acreditan que el contenido binario se haya descargado, firmado o probado.
- La primera pasada intercala familias. La segunda comprueba una generación de variantes. Las altas también entran en el siguiente barrido. El nombre de archivo tiene prioridad al identificar i386. Se permiten nombres iguales bajo URL distintas.
- Se admiten hasta 256 variantes por índice. El informe indica índices truncados, inaccesibles o vacíos. La cuota de metadatos por respuesta es de 16 MiB en Node y de 4 MiB en la edición privada alojada. Un índice protegido puede impedir descubrir nuevas versiones aunque la ISO esté disponible.
- El catálogo principal de la web se modifica en la copia de trabajo. Para publicar cambios se requiere revisar el resultado y efectuar el despliegue de AUX por separado. Ninguna tarea modifica automáticamente el catálogo activo de Excalibur.

## Ask Jeeves

El servidor de Excalibur consulta `/v1/models` en el puerto local asignado, ajusta el contexto a 4.096 tokens entre entrada y salida y envía una única petición a `/v1/chat/completions` para el modelo solicitado. Las dos consolas comparten esta ruta. El sitio privado necesita acceso HTTPS al servidor del crawler ya actualizado. La [guía de conexión](EXCALIBUR.md) explica cómo aislar un error de autenticación, selección o inferencia.

Los proveedores externos son opcionales. En Sites se usa el cURL del cliente con la clave propia. La distribución Node admite la configuración de claves en el servidor. Los problemas HTTP 401 y 403 requieren revisar el acceso. El 429 indica capacidad ocupada y el 502 o 504 requiere comprobar la pasarela y el servicio. El ejecutor de lotes funciona independientemente de la disponibilidad de Jeeves.

## Alcance de las pruebas

Se comprobaron la instalación limpia con npm, TypeScript, la compilación y las pruebas automáticas. La simulación C:0 recorre 1.002 entradas por API y terminal, incluidas pausas y reanudaciones. La verificación C:3 se hizo con respuestas HTTP controladas, con casos de 404, 410, rechazo de HTML, Range, i386, índices parciales, duplicados y discrepancias de sumas. Las pruebas no certifican la disponibilidad actual de los enlaces externos ni la inferencia real de Excalibur.
