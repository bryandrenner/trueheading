#!/usr/bin/env bash
# Scans for known vulnerabilities with OSV-Scanner, in its container: every
# lockfile in the repository, as the `scan-dependencies` Nx target does, or the
# packages in a deployable's image, as `scan-image` does, once `package` has built
# it for HEAD.
#
# Usage, with the project's name, and its path from the repository's root:
#
#   tools/osv-scanner.sh dependencies
#   tools/osv-scanner.sh image api apps/api

set -euo pipefail

# renovate: datasource=docker
readonly IMAGE=ghcr.io/google/osv-scanner:v2.7.0@sha256:4f3b7e2c64b9d38a5febc5a7e4a3dfef1d1362f726dea7a2ef4762b46469fcd0

# By default, the scanner reads the configuration beside each lockfile. Naming the
# repository's applies its ignored vulnerabilities to them all.
readonly CONFIG=/repo/osv-scanner.toml

main() {
  cd "$(dirname "$0")/.."

  case "${1:-} $#" in
    "dependencies 1") osv_scanner source --recursive --config "$CONFIG" /repo ;;
    "image 3") scan_image "$2" "$3" ;;
    *)
      echo "Usage: tools/osv-scanner.sh dependencies | image <project> <path>" >&2
      exit 1
      ;;
  esac
}

# The scanner's container can't reach Podman, so it reads the image from a file.
scan_image() {
  local -r project=$1 archive=$2/.local/image.tar
  # On Linux, `podman save` refuses to write over an archive.
  rm -f "$archive"
  mkdir -p "$(dirname "$archive")"
  podman save --format docker-archive --output "$archive" "b2c-starter-$project:$(git rev-parse HEAD)"
  osv_scanner image --config "$CONFIG" --archive "/repo/$archive"
}

osv_scanner() {
  podman run --rm --volume "$PWD:/repo:ro" "$IMAGE" scan "$@"
}

main "$@"
