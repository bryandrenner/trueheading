#!/usr/bin/env bash
# Lints one OpenTofu configuration with TFLint, in its container, since mise
# doesn't install it. The `tflint` Nx target runs it.
#
# Usage, with the configuration's path from the repository's root:
#
#   tools/tflint.sh infra/dns

set -euo pipefail

# renovate: datasource=docker
readonly IMAGE=ghcr.io/terraform-linters/tflint:v0.65.0@sha256:2788f4d4fc663c0e953b011b01bf443fe5bfce7587ee916e588e6057b85d6359

main() {
  if [[ $# -ne 1 ]]; then
    echo "Usage: tools/tflint.sh <configuration>" >&2
    exit 1
  fi

  cd "$(dirname "$0")/.."

  local -a options=(--rm --volume "$PWD:/repo:ro")
  # Where TFLint's plugins are already installed, such as in a cloud session, whose
  # network blocks the API that `--init` finds them through. It then finds them here.
  if [[ -n ${TFLINT_PLUGIN_CACHE:-} ]]; then
    options+=(--volume "$TFLINT_PLUGIN_CACHE:/tflint-plugins:ro" --env TFLINT_PLUGIN_DIR=/tflint-plugins)
  fi
  options+=(
    --workdir "/repo/$1"
    # Passes on the token, if it's set, since GitHub rate-limits anonymous downloads
    # of the AWS ruleset.
    --env GITHUB_TOKEN
    # The image runs `tflint` alone, but what `--init` installs goes with the
    # container, so one container has to run both commands.
    --entrypoint sh
  )

  podman run "${options[@]}" "$IMAGE" \
    -c 'tflint --config=/repo/infra/.tflint.hcl --init && tflint --config=/repo/infra/.tflint.hcl'
}

main "$@"
