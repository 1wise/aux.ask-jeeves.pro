<!-- Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s -->

# Ask-Jeeves Crawler 2.0.0 · Modelos de Excalibur

La interfaz y la consola rápida envían las preguntas al servidor de `aux.ask-jeeves.pro`. Solo el servidor de Excalibur contacta con `10.42.10.1`. El navegador y el sitio privado usan HTTPS. Esta revisión sustituye la anterior dependencia de `ask-jeeves.pro/api/jeeves/consultar` en el crawler. Las variables antiguas `ASK_JEEVES_GATEWAY_URL` y `ASK_JEEVES_GATEWAY_TOKEN` quedan sin efecto.

## 1. Identificar los modelos

En el clon actualizado, con Node.js 24 y las dependencias instaladas, ejecutar desde la red de Excalibur.

```bash
cd /opt/aux-ask-jeeves
npm ci --no-audit --no-fund
npm run llm:check
```

La comprobación lee `GET /v1/models` por HTTP en los puertos indicados por `AUX_LLM_PORTS`. El rango inicial es 9070–9079 porque solo se conoce el prefijo 907x. Una vez identificados los motores, limitar la lista a los puertos reales, separados por comas, en `/opt/aux-ask-jeeves/.env`. La salida muestra los identificadores devueltos por los motores. Un puerto sin servicio no impide usar un modelo identificado en otro puerto. La prueba de inventario devuelve un código distinto de cero si falta algún modelo de los seis configurados.

Una prueba de inferencia puntual envía solo una instrucción de control al modelo seleccionado.

```bash
npm run llm:check -- --test qwen3-4b
```

Se espera una respuesta final con `AUX_OK`. El formato previsto es compatible con llama.cpp y OpenAI. La solicitud usa `POST /v1/chat/completions`, el identificador que anunció el motor, `messages`, `max_tokens` y `stream: false`. Se lee `choices[0].message.content`. Nunca se envía la misma pregunta a varios motores para probar cuál responde.

## 2. Resolver alias o puertos repetidos

El catálogo admite los nombres completos GGUF y los nombres cortos. Usar los sufijos `_PORT` y `_ID` si hay ambigüedad. El valor de `_ID` debe coincidir exactamente con el anunciado por el motor. `_PORT` debe estar en la lista de puertos autorizados. Ambos son opcionales.

| Modelo del crawler | Prefijo de las variables |
| --- | --- |
| Gemma 3 12B IT | `AUX_LLM_GEMMA_3_12B_IT` |
| Qwen3 4B | `AUX_LLM_QWEN3_4B` |
| DeepSeek R1 Distill Qwen 7B | `AUX_LLM_DEEPSEEK_R1_DISTILL_QWEN_7B` |
| Ministral 3 8B | `AUX_LLM_MINISTRAL_3_8B` |
| GPT-OSS 20B | `AUX_LLM_GPT_OSS_20B` |
| Llama 3.1 8B Instruct | `AUX_LLM_LLAMA_3_1_8B_INSTRUCT` |

Para Qwen se pueden definir `AUX_LLM_QWEN3_4B_PORT` y `AUX_LLM_QWEN3_4B_ID`. El número de puerto por sí solo no autoriza enviar la pregunta a un modelo distinto.

## 3. Acceso y despliegue

- Se reutiliza el fichero de usuarios del laboratorio `/etc/nginx/jeeves.htpasswd`. La unidad recibe una copia privada mediante `LoadCredential`. El instalador requiere `/usr/bin/htpasswd`, disponible en Fedora mediante `sudo dnf install httpd-tools`. El proceso verifica la contraseña por la entrada estándar. Tras cambiar el fichero, reiniciar la unidad para renovar la copia.
- Como alternativa, configurar el par `AUX_LLM_USER` y `AUX_LLM_PASSWORD` en el entorno privado del servicio. Si Nginx exige Basic, ese mismo par debe ser válido en Nginx. Mantener el fichero de entorno fuera de Git y sin acceso público.
- Si los motores exigen una clave de servicio Bearer, definir `AUX_LLM_API_KEY` y limitar primero `AUX_LLM_PORTS` a los motores autorizados. El salto privado usa HTTP. Debe circular por la red interna de confianza. Las credenciales Basic del navegador nunca se envían a los motores.
- El proxy HTTPS debe conservar la cabecera Authorization en las dos rutas y admitir respuestas largas. La plantilla de Nginx está en `deploy/nginx-aux.ask-jeeves.pro.conf`. El instalador no cambia el proxy ni los certificados.

Desde la copia de trabajo actualizada, después de comprobar el inventario y el modelo, ejecutar la instalación y comprobar el dominio.

```bash
bash deploy/install-excalibur.sh
curl -fsS https://aux.ask-jeeves.pro/api/health
```

La señal de esta revisión es `"local_inference":"openai-v1"`. Solo indica que está instalada la ruta. El sitio privado comprueba esa señal antes de reenviar las credenciales de laboratorio. Para comprobar el recorrido completo, usar **Consola rápida → Excalibur → Probar modelo** o ejecutar la petición siguiente, con el usuario del laboratorio definido en `JEEVES_USER`. cURL pedirá la contraseña.

```bash
curl --fail-with-body -sS --max-time 100 --user "$JEEVES_USER" \
  -H 'Content-Type: application/json' \
  --data '{"profile":"local","model_id":"qwen3-4b","mode":"recommend","architecture":"all","query":"","max_output_tokens":256,"test":true}' \
  https://aux.ask-jeeves.pro/api/quick/ai/ask
```

## 4. Interpretar el resultado

| Señal | Comprobación |
| --- | --- |
| Falla el inventario | Revisar la ruta a la IP privada, el puerto, el protocolo HTTP y la existencia de `/v1/models`. |
| El ID no coincide | Revisar los alias de la sección 2. |
| El inventario funciona y falla la respuesta | Revisar la plantilla de chat, el presupuesto de tokens y el formato de respuesta. |
| La prueba local funciona y la web devuelve 401 | Revisar Basic, la credencial de systemd y el proxy. |
| 429 | Hay otra generación en curso. |
| 503 en el sitio privado | Revisar la señal de despliegue, el inventario o el acceso desde el dominio público, según el mensaje recibido. |
| 504 | Revisar tiempos de generación y espera del proxy. |

El barrido del catálogo sigue funcionando aunque la inferencia no esté disponible. No hace falta exponer públicamente los puertos privados.
