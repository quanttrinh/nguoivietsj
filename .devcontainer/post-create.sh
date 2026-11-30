#!/usr/bin/env sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repo_root=$(dirname -- "$script_dir")
cd "$repo_root"

export PATH="$HOME/.local/share/aquaproj-aqua/bin:$PATH"

(
  cd aqua
  aqua policy allow aqua-policy.yaml
  aqua i
)

doppler run -- bash -c 'env "npm_config_//npm.pkg.github.com/:_authToken=$NODE_AUTH_TOKEN" aube ci'

apm install --frozen

aube exec astro telemetry disable

doppler run -- node --import ./scripts/register-node.ts manage.ts migrate --target local
doppler run -- node --import ./scripts/register-node.ts manage.ts seed
