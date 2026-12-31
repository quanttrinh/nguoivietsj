#!/usr/bin/env sh
# Runs on the host. Gives the container this folder's Doppler login, project and config.
set -eu
umask 077
mkdir -p "$HOME/.doppler"

doppler_value() {
  doppler configure get "$1" --plain 2>/dev/null || true
}

cat > "$HOME/.doppler/devcontainer.env" <<EOF
DOPPLER_TOKEN=$(doppler_value token)
DOPPLER_PROJECT=$(doppler_value project)
DOPPLER_CONFIG=$(doppler_value config)
EOF
