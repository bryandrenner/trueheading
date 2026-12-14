#!/usr/bin/env bash
# Scans every commit for secrets with gitleaks, in its container. The
# `scan-secrets` Nx target runs it.
#
# Usage:
#
#   tools/gitleaks.sh

set -euo pipefail

# renovate: datasource=docker
readonly IMAGE=ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f

main() {
  cd "$(dirname "$0")/.."

  # `git`, rather than `dir`, scans the history, so it finds a secret that was
  # committed, then deleted. `--verbose` prints each finding, with the fingerprint
  # that .gitleaksignore takes, and `--redact` keeps the secret itself out of the log.
  podman run --rm --volume "$PWD:/repo:ro" "$IMAGE" \
    git --no-banner --redact --verbose /repo
}

main "$@"
