#!/usr/bin/env bash
# Lints one OpenTofu configuration with TFLint, in its container, since mise
# doesn't install it. The `tflint` Nx target runs it.
#
# Usage, with the configuration's path from the repository's root:
#
#   tools/tflint.sh infra/dns
#
# Or, to install the plugins that infra/.tflint.hcl names, as the
# `install-tflint-plugins` Nx target does once, before the `tflint` targets, so
# that they don't all write the same plugin at once:
#
#   tools/tflint.sh --install-plugins

set -euo pipefail

# renovate: datasource=docker
readonly IMAGE=ghcr.io/terraform-linters/tflint:v0.65.0@sha256:2788f4d4fc663c0e953b011b01bf443fe5bfce7587ee916e588e6057b85d6359
readonly CONFIG=/repo/infra/.tflint.hcl
readonly PLUGINS="$HOME/.cache/b2c-starter/tflint-plugins"

main() {
  if [[ $# -ne 1 ]]; then
    echo "Usage: tools/tflint.sh <configuration> | --install-plugins" >&2
    exit 1
  fi

  cd "$(dirname "$0")/.."

  if [[ $1 == --install-plugins ]]; then
    run_tflint /repo "tflint --config=$CONFIG --init"
  else
    # Installs the plugins too, if they're missing, as when this script runs
    # alone. Once they're in the cache, `--init` needs no network.
    run_tflint "/repo/$1" "tflint --config=$CONFIG --init && tflint --config=$CONFIG"
  fi
}

# Runs a shell command in TFLint's container, from a folder of the repository.
run_tflint() {
  local -r workdir=$1 command=$2
  local -a options=(--rm --volume "$PWD:/repo:ro" --workdir "$workdir")

  # Keeps TFLint's plugins between containers, so that `--init` downloads each
  # version from GitHub once, rather than on every run.
  if [[ -n ${TFLINT_PLUGIN_CACHE:-} ]]; then
    # Where they're already installed, such as in a cloud session, whose network
    # blocks the API that `--init` finds them through.
    options+=(--volume "$TFLINT_PLUGIN_CACHE:/tflint-plugins:ro")
  else
    mkdir -p "$PLUGINS"
    options+=(--volume "$PLUGINS:/tflint-plugins")
  fi

  options+=(
    --env TFLINT_PLUGIN_DIR=/tflint-plugins
    # Passes on the token, if it's set, since GitHub rate-limits anonymous downloads
    # of the AWS ruleset.
    --env GITHUB_TOKEN
    # The image runs `tflint` alone, so one container runs both `--init` and the lint.
    --entrypoint sh
  )

  podman run "${options[@]}" "$IMAGE" -c "$command"
}

main "$@"
