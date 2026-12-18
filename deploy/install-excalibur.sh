#!/usr/bin/env bash
# Timestamp: 2026-12-18 | Version: 2.0.0 | Author & Credits: https://www.alawise.es/1-s
# Build outside the running service. Only the crawler unit is switched after all checks pass.
set -euo pipefail
umask 022
app_dir="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd -P)}"
cd "$app_dir"
case "${1:-}" in
    --pull)
        # Do not relax Git ownership checks or modify a root-owned checkout.
        if [[ ! -O . || ! -O .git || ! -w . || ! -w .git ]]; then
            dir="$(mktemp -d "$HOME/aux-ask-jeeves.XXXXXXXX")"
            git clone --depth 1 --branch main https://github.com/1wise/aux.ask-jeeves.pro.git "$dir"
            cd "$dir"
            unset APP_DIR
            npm run llm:check -- --test qwen3-4b
            exec bash deploy/install-excalibur.sh
        fi
        git pull --ff-only origin main
        exec bash deploy/install-excalibur.sh ;;
    --check|'') ;;
    *) echo 'Usage: bash deploy/install-excalibur.sh [--check|--pull]' >&2; exit 2 ;;
esac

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
if [[ "${1:-}" == '--check' ]]; then
    echo 'Build and dry run passed. No services changed.'
    exit 0
fi

# Use the system Node binary, independent of the interactive shell and its home directory.
[[ -x /usr/bin/node ]] || { echo 'Missing /usr/bin/node.' >&2; exit 1; }
/usr/bin/node --import tsx --input-type=module -e 'process.env.AUX_BATCH_MODE="1"; await import("./server.ts")'
unit=aux-ask-jeeves.service
dest="/etc/systemd/system/$unit"
port=3000
if systemctl is-active --quiet "$unit"; then
    running=yes
else
    running=no
    # Never stop another application just to free the web port.
    /usr/bin/node -e 'require("node:net").createServer().listen(3000,"127.0.0.1",function(){this.close()})'
fi
sudo -v
rel="$(sudo mktemp -d "/opt/aux-ask-jeeves-v$version.XXXXXXXX")"
sudo cp -R --no-preserve=ownership dist public src quick scripts node_modules aux.config.json package.json server.ts "$rel/"
sudo chmod 0755 "$rel"
sudo chmod -R a+rX "$rel"
if command -v restorecon >/dev/null; then sudo restorecon -R "$rel"; fi
# Keep the existing /opt/aux-ask-jeeves/.env in place and the registry outside the release.
sed "s|^WorkingDirectory=.*|WorkingDirectory=$rel|" "deploy/$unit" > "$unit"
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
base="http://127.0.0.1:$port"
curl -fsS --retry 12 --retry-connrefused --retry-delay 1 --max-time 5 "$base/api/health" -o health.json
curl -fsS --max-time 5 "$base/api/crawler/manifest" -o manifest.json
curl -fsS --max-time 5 "$base/api/ai/models" -o models.json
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
trap - ERR
sudo systemctl enable "$unit"
echo "Ask-Jeeves Crawler $version active at $base. Release $rel"
echo 'Verify proxy separately with curl -fsS https://aux.ask-jeeves.pro/api/health'
