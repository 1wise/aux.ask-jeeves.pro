<!-- Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s -->

# Ask-Jeeves Crawler 2.0.0 · Modelos de Excalibur

Las dos consolas envían las consultas por HTTPS a `aux.ask-jeeves.pro`. El servidor del crawler debe ejecutarse en el mismo espacio de red que los procesos de llama.cpp. Solo Excalibur conecta con `127.0.10.1`. El transporte local usa un cliente HTTP independiente del proxy del sistema y rechaza redirecciones. Mantener los puertos de inferencia en la interfaz local.

## 1. Probar Qwen desde la cuenta de despliegue

Con Node.js 24 y Git en Excalibur, crear una copia nueva de main en el directorio personal. Si Git indica `dubious ownership` o npm devuelve `EACCES` en /opt, esta vía conserva la propiedad y los permisos. El diagnóstico funciona sin instalar dependencias. Los pasos enlazados con `&&` se detienen al primer error.

```bash
cd "$HOME" &&
dir=$(mktemp -d "$HOME/aux-ask-jeeves.XXXXXXXX") &&
git clone --depth 1 --branch main https://github.com/1wise/aux.ask-jeeves.pro.git "$dir" &&
cd "$dir" &&
npm run llm:check -- --test qwen3-4b
```

La prueba consulta únicamente el puerto 17002. Verifica el ID de `GET /v1/models` y envía una instrucción breve mediante `POST /v1/chat/completions`. La respuesta esperada en `choices[0].message.content` contiene `AUX_OK`. La prueba directa no comprueba el proxy web. Si hay un alias personalizado o una clave de servicio, el diagnóstico toma las variables del entorno de la terminal o del archivo privado `.env` del clon. No se copia el entorno de producción.

Para obtener el inventario de los seis puertos sin generar texto, ejecutar `npm run llm:check` en el mismo clon. Este inventario devuelve un error si falta un motor. El fallo de un puerto no bloquea la prueba individual de otro.

## 2. Mapa de llama-server

| Puerto de 127.0.10.1 | Modelo del crawler | Archivo de Excalibur |
| --- | --- | --- |
| 17001 | `gemma-3-12b-it` | `gemma-3-12b-it-Q4_K_M.gguf` |
| 17002 | `qwen3-4b` | `Qwen3-4B-Q4_K_M.gguf` |
| 17003 | `deepseek-r1-distill-qwen-7b` | `DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf` |
| 17004 | `ministral-3-8b` | `Ministral-3-8B-Instruct-2512-Q4_K_M.gguf` |
| 17005 | `gpt-oss-20b` | `gpt-oss-20b-MXFP4.gguf` |
| 17006 | `llama-3.1-8b-instruct` | `Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf` |

El servidor ignora `AUX_LLM_PORTS` y los antiguos valores por modelo terminados en `_PORT`. Acepta nombres de catálogo y rutas al archivo GGUF. Si se configuró un alias de llama.cpp, declarar el ID anunciado exactamente, por ejemplo mediante `AUX_LLM_QWEN3_4B_ID`. El puerto permanece fijo. Para otros modelos se usa el ID del crawler en mayúsculas, con guiones y puntos convertidos en guiones bajos, entre `AUX_LLM_` y `_ID`.

Cada proceso tiene `-c 4096`. El crawler mide la plantilla con `/apply-template` y `/tokenize`, reserva 64 tokens y limita la salida a 2.048 o al espacio restante. Si la versión de llama.cpp carece de esas rutas, estima la entrada por tamaño en bytes. Cuando falta espacio, reduce listas de referencias por filas completas y conserva la pregunta. Si aun así no cabe, devuelve HTTP 422.

## 3. Acceso y despliegue

- Se reutiliza el fichero de usuarios del laboratorio `/etc/nginx/jeeves.htpasswd`. La unidad recibe una copia privada mediante `LoadCredential`. El instalador requiere `/usr/bin/htpasswd`, disponible en Fedora mediante `sudo dnf install httpd-tools`. El proceso verifica la contraseña por la entrada estándar. Tras cambiar el fichero, reiniciar la unidad para renovar la copia.
- Como alternativa, configurar el par `AUX_LLM_USER` y `AUX_LLM_PASSWORD` en el entorno privado del servicio. Si Nginx exige Basic, ese mismo par debe ser válido en Nginx. Mantener el fichero de entorno fuera de Git y sin acceso público.
- Si los motores exigen una clave de servicio Bearer, definir `AUX_LLM_API_KEY` para los seis procesos locales. Las credenciales Basic del navegador no se envían a los motores.
- El proxy HTTPS debe conservar la cabecera Authorization en las dos rutas y admitir respuestas largas. La plantilla de Nginx está en `deploy/nginx-aux.ask-jeeves.pro.conf`. El instalador no cambia el proxy ni los certificados.

### Puerto web y proxy

En el registro del 18 de diciembre Qwen devolvió `AUX_OK` directamente y los seis motores anunciaron el archivo previsto. La instalación se interrumpió antes de activar la unidad al encontrar ocupado el puerto web `127.0.0.1:3000`. El proceso que lo ocupa puede pertenecer a otro proyecto. Conservarlo hasta identificarlo.

Desde el clon de main en la cuenta de despliegue, después de comprobar Qwen, ejecutar los siguientes pasos. El puerto 17300 es una propuesta local. La comprobación inicial termina con un error claro si también está en uso. En ese caso, seleccionar otro puerto libre entre 1024 y 65535 y sustituir 17300 en los comandos y en el proxy.

```bash
git pull --ff-only origin main &&
bash deploy/install-excalibur.sh --port 17300 &&
curl --noproxy 127.0.0.1 -fsS http://127.0.0.1:17300/api/health
```

Para comprobar únicamente el puerto, usar `bash deploy/install-excalibur.sh --check-port --port 17300`. Las siguientes instalaciones sin `--port` conservan el puerto de la unidad del crawler. El instalador fija la dirección y el puerto al arrancar, aunque el archivo de entorno tenga valores anteriores. Las plantillas generadas en el panel y en la carpeta `proxy/` de la versión instalada permiten revisar el destino. El instalador no abre puertos externos.

Antes de cambiar Nginx, identificar el proceso anterior y el bloque del dominio. Revisar las directivas `proxy_pass` de la web y de la API en ese bloque. Si comparten un destino con otros sitios, separar la ruta del crawler. Mantener la autenticación, los certificados y las demás directivas. Evitar sustituciones globales de 3000.

```bash
sudo ss -ltnp 'sport = :3000'
sudo nginx -T 2>/dev/null | awk '
  /^# configuration file / { f=$0; v=0 }
  /server_name / { v=($0 ~ /aux[.]ask-jeeves[.]pro/); if(v) print f,$0 }
  v && /proxy_pass / { print $0 }
'
```

Si el host se sirve con Nginx y se ha validado la aplicación local, el destino para ambas rutas de este host será `proxy_pass http://127.0.0.1:17300;`. Después de revisar y guardar el cambio en el archivo del dominio, validar antes de recargar. Si se usa Caddy, la plantilla equivalente está en `proxy/Caddyfile` y se omiten los comandos de Nginx.

```bash
sudo nginx -t && sudo systemctl reload nginx &&
curl -fsS https://aux.ask-jeeves.pro/api/health
```

Las señales de esta revisión son `"local_inference":"openai-v1"`, `"local_transport":"llama-loopback"` y `"local_context_tokens":4096`. Indican que está instalada la ruta. El sitio privado comprueba las tres señales antes de reenviar las credenciales de laboratorio. Para comprobar el recorrido completo, usar **Consola rápida → Excalibur → Probar modelo** o ejecutar la petición siguiente, con el usuario del laboratorio definido en `JEEVES_USER`. cURL pedirá la contraseña.

```bash
curl --fail-with-body -sS --max-time 100 --user "$JEEVES_USER" \
  -H 'Content-Type: application/json' \
  --data '{"profile":"local","model_id":"qwen3-4b","mode":"recommend","architecture":"all","query":"","max_output_tokens":256,"test":true}' \
  https://aux.ask-jeeves.pro/api/quick/ai/ask
```

## 4. Interpretar el resultado

| Señal | Comprobación |
| --- | --- |
| EADDRINUSE | Identificar el proceso con `ss` y elegir un puerto web libre. No cambiar los puertos de llama.cpp. |
| Falla el inventario | Desde Excalibur, revisar el puerto y probar `curl -fsS --max-time 5 http://127.0.10.1:17002/v1/models` para Qwen. |
| El ID no coincide | Revisar los alias de la sección 2. |
| El inventario funciona y falla la respuesta | Revisar la plantilla de chat, el presupuesto de tokens y el formato de respuesta. |
| La prueba local funciona y la web devuelve 401 | Revisar Basic, la credencial de systemd y el proxy. |
| 429 | Hay otra generación en curso. |
| 503 en el sitio privado | Revisar la señal de despliegue, el inventario o el acceso desde el dominio público, según el mensaje recibido. |
| 504 | Revisar tiempos de generación y espera del proxy. |

El barrido del catálogo sigue funcionando aunque la inferencia no esté disponible. No hace falta exponer públicamente los puertos privados.
