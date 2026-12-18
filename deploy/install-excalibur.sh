#!/usr/bin/env bash
# Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
# Build outside the running service. Only the crawler unit is switched after all checks pass.
set -euo pipefail
umask 022
app_dir="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd -P)}"
cd "$app_dir"
usage() {
    echo 'Usage: bash deploy/install-excalibur.sh [--check|--check-port|--pull] [--port 1024..65535]' >&2
    exit 2
}
accion=install
pedido=''
while (( $# )); do
    case "$1" in
        --pull|--check|--check-port)
            [[ "$accion" == install ]] || usage
            accion="$1"
            shift ;;
        --port)
            [[ $# -ge 2 && -z "$pedido" && "$2" =~ ^[1-9][0-9]{3,4}$ ]] || usage
            (( $2 >= 1024 && $2 <= 65535 )) || usage
            pedido="$2"
            shift 2 ;;
        *) usage ;;
    esac
done
if [[ "$accion" == --pull ]]; then
    # Keep the operator's port selection after updating the checkout.
    if [[ ! -O . || ! -O .git || ! -w . || ! -w .git ]]; then
        dir="$(mktemp -d "$HOME/aux-ask-jeeves.XXXXXXXX")"
        git clone --depth 1 --branch main https://github.com/1wise/aux.ask-jeeves.pro.git "$dir"
        cd "$dir"
        unset APP_DIR
        npm run llm:check -- --test qwen3-4b
    else
        git pull --ff-only origin main
    fi
    if [[ -n "$pedido" ]]; then exec bash deploy/install-excalibur.sh --port "$pedido"; fi
    exec bash deploy/install-excalibur.sh
fi

unit=aux-ask-jeeves.service
dest="/etc/systemd/system/$unit"
anterior=''
running=no
if [[ "$accion" != --check && -r "$dest" ]]; then
    # Read only the listen port of this unit. Do not source an environment file.
    anterior="$(sed -nE 's|^ExecStart=/usr/bin/env PORT=([0-9]+) AUX_BIND_HOST=127\.0\.0\.1 /usr/bin/node --import tsx server\.ts$|\1|p; s|^Environment=PORT=([0-9]+)$|\1|p' "$dest")"
    if [[ ! "$anterior" =~ ^[1-9][0-9]{3,4}$ ]] || (( anterior < 1024 || anterior > 65535 )); then
        echo "Revisar la configuración de $dest antes de sustituir una unidad personalizada." >&2
        exit 1
    fi
fi
port="${pedido:-${anterior:-3000}}"
base="http://127.0.0.1:$port"

comprobar_puerto() {
    # Never terminate an unknown listener. Only the active crawler can reuse
    # its own configured endpoint during an in-place update.
    running=no
    if systemctl is-active --quiet "$unit" 2>/dev/null; then
        running=yes
        if [[ -z "$anterior" ]]; then
            echo "Unidad activa sin una plantilla reconocida. Revisar systemctl cat $unit." >&2
            exit 1
        fi
        if [[ "$port" == "$anterior" ]]; then
            echo "Actualización de $unit en su puerto actual $base."
            return 0
        fi
    fi
    node --input-type=module - "$port" <<'NODE'
import {createServer} from 'node:net'
const port=Number(process.argv[2])
const host='127.0.0.1'
const srv=createServer(socket=>socket.destroy())
srv.once('error',err=>{
    console.error(host+':'+port+' · '+err.code+'. No se ha cambiado ningún servicio.')
    if(err.code==='EADDRINUSE'){
        console.error("Identificar el proceso con sudo ss -ltnp 'sport = :"+port+"'")
        if(port===3000) console.error('Alternativa para el crawler: bash deploy/install-excalibur.sh --port 17300')
    }
    process.exitCode=1
})
srv.listen({host,port,exclusive:true},()=>srv.close(()=>console.log(host+':'+port+' disponible.')))
NODE
}

if [[ "$accion" != --check ]]; then
    comprobar_puerto
    if [[ "$accion" == --check-port ]]; then exit 0; fi
fi

version="$(node -p 'require("./package.json").version')"
[[ "$version" == '2.0.0' ]] || { echo 'Expected Ask-Jeeves Crawler 2.0.0.' >&2; exit 1; }
stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
# Never copy live state, credentials or downloaded ISOs into a release.
cp -R src quick scripts tests deploy public consola index.html server.ts aux.config.json \
    package.json package-lock.json tsconfig.json vite.config.ts "$stage/"
cd "$stage"
npm ci --no-fund --no-audit
npm test
npm run lint
npm run build
npm run sweep -- --level 0 --out dry-run
node --input-type=module <<'NODE'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = path => JSON.parse(readFileSync(path))
const base = read('src/data/catalog.json')
assert.deepEqual(read('dry-run/catalog.json'),base)
assert.equal(read('dry-run/report.json').results.length,base.entries.length)
console.log('Catalog dry run OK',base.version,base.entries.length)
NODE
# Render examples only. Never rewrite a shared virtual host or reload a proxy.
mkdir proxy
for plantilla in nginx-aux.ask-jeeves.pro.conf Caddyfile; do
    sed "s|127\.0\.0\.1:3000|127.0.0.1:$port|g" "deploy/$plantilla" > "proxy/$plantilla"
    grep -Fq "127.0.0.1:$port" "proxy/$plantilla"
done
if [[ "$accion" == --check ]]; then
    echo 'Build and dry run passed. No services changed.'
    exit 0
fi

# Use the system Node binary, independent of the interactive shell and its home directory.
[[ -x /usr/bin/node ]] || { echo 'Missing /usr/bin/node.' >&2; exit 1; }
/usr/bin/node --import tsx --input-type=module -e 'process.env.AUX_BATCH_MODE="1"; await import("./server.ts")'
# The port may have changed owners while the project was compiling.
comprobar_puerto
sudo -v
rel="$(sudo mktemp -d "/opt/aux-ask-jeeves-v$version.XXXXXXXX")"
sudo cp -R --no-preserve=ownership dist public proxy src quick scripts node_modules aux.config.json package.json server.ts "$rel/"
sudo chmod 0755 "$rel"
sudo chmod -R a+rX "$rel"
if command -v restorecon >/dev/null; then sudo restorecon -R "$rel"; fi
# Keep the existing /opt/aux-ask-jeeves/.env in place and the registry outside the release.
sed -e "s|^WorkingDirectory=.*|WorkingDirectory=$rel|" \
    -e "s|^ExecStart=/usr/bin/env PORT=3000 |ExecStart=/usr/bin/env PORT=$port |" \
    "deploy/$unit" > "$unit"
grep -Fq "ExecStart=/usr/bin/env PORT=$port AUX_BIND_HOST=127.0.0.1 " "$unit"
# Fail before switching the existing service if neither auth method works.
# With dedicated environment credentials there is no need to load htpasswd.
if sudo test -s /opt/aux-ask-jeeves/.env &&
    sudo grep -Eq '^AUX_LLM_USER=.+' /opt/aux-ask-jeeves/.env &&
    sudo grep -Eq '^AUX_LLM_PASSWORD=.+' /opt/aux-ask-jeeves/.env; then
    sed -i '/^LoadCredential=jeeves.htpasswd:/d' "$unit"
elif ! sudo test -s /etc/nginx/jeeves.htpasswd || [[ ! -x /usr/bin/htpasswd ]]; then
    echo 'Missing /etc/nginx/jeeves.htpasswd or /usr/bin/htpasswd (Fedora httpd-tools).' >&2
    echo 'Configure laboratory authentication before enabling direct inference.' >&2
    exit 1
fi
old=no
if sudo test -f "$dest"; then
    sudo cp -p "$dest" "$rel/previous.unit"
    sudo chmod 0600 "$rel/previous.unit"
    old=yes
fi
rollback() {
    trap - ERR
    echo 'Health check failed. Restoring previous crawler unit.' >&2
    sudo systemctl stop "$unit" || true
    if [[ "$old" == yes ]]; then
        sudo install -m 0644 "$rel/previous.unit" "$dest"
    else
        sudo rm -f -- "$dest"
    fi
    sudo systemctl daemon-reload
    if [[ "$running" == yes ]]; then sudo systemctl start "$unit"; fi
    exit 1
}
trap rollback ERR
sudo install -m 0644 "$unit" "$dest"
sudo systemctl daemon-reload
sudo systemctl restart "$unit"
# A short startup delay is normal. Only show the connection error if retries fail.
curl -q --noproxy 127.0.0.1 -fsS --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 "$base/api/health" -o health.json 2>health.err || {
    tail -n 1 health.err >&2
    rollback
}
curl -q --noproxy 127.0.0.1 -fsS --max-time 5 "$base/api/crawler/manifest" -o manifest.json
curl -q --noproxy 127.0.0.1 -fsS --max-time 5 "$base/api/ai/models" -o models.json
/usr/bin/node --input-type=module <<'NODE'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const json = p => JSON.parse(readFileSync(p))
const cat = json('src/data/catalog.json')
for(const file of ['health.json','manifest.json']){
    const data=json(file)
    assert.equal(data.version,json('package.json').version)
    assert.equal(data.local_inference,'openai-v1')
    assert.equal(data.local_transport,'llama-loopback')
    assert.equal(data.local_context_tokens,4096)
    assert.equal(data.catalog_version,cat.version)
    assert.equal(data.domain,'aux.ask-jeeves.pro')
}
assert.equal(json('health.json').catalog_resources,cat.entries.length)
assert.ok(json('models.json').local_models.length)
console.log(JSON.stringify(json('health.json')))
NODE
sudo systemctl is-active --quiet "$unit"
trap - ERR
sudo systemctl enable "$unit"
echo "Ask-Jeeves Crawler $version active at $base. Release $rel"
echo "Plantillas adaptadas en $rel/proxy/. El proxy actual se conserva."
echo "Destino de aux.ask-jeeves.pro para la web y la API: proxy_pass $base;"
echo 'Verificación pública: curl -fsS https://aux.ask-jeeves.pro/api/health'
