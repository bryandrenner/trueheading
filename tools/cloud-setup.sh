#!/usr/bin/env bash
# Provisions a Claude Code cloud session's VM with the repository's toolchain, at
# the versions the repository pins, and warms its package caches. The cloud
# environment's setup script runs it as root, from the directory above the
# checkout, and the VM is snapshotted afterward. cloud-session-start.sh runs it
# again if a pin has moved since. See Cloud agent sessions, in CONTRIBUTING.md.
#
# Usage:
#
#   bash b2c-starter/tools/cloud-setup.sh

set -euo pipefail

# Ahead of the image's own Node, in /opt/node22/bin, on the PATH. /usr/local/bin
# isn't.
readonly BIN=/root/.local/bin
readonly DOTNET_ROOT=/usr/share/dotnet

main() {
  cd "$(dirname "$0")/.."
  mkdir -p "$BIN"
  export PATH="$BIN:$PATH"
  DOWNLOADS=$(mktemp -d)
  trap 'rm -rf "$DOWNLOADS"' EXIT

  install_node "$(<.nvmrc)"
  install_dotnet
  install_just "$(setup_action_version just-version)"
  install_tofu "$(setup_action_version tofu_version)"
  install_container_runtime
  install_nx
  warm_caches
}

install_node() {
  local -r version=$1
  local -r name="node-v$version-linux-x64"
  download_verified "https://nodejs.org/dist/v$version" "$name.tar.xz" SHASUMS256.txt
  tar -xJf "$DOWNLOADS/$name.tar.xz" -C /opt
  ln -sfn "/opt/$name" /opt/node
  link_node_commands
}

# Global npm packages, such as Nx, install beside Node, so this runs again after
# each.
link_node_commands() {
  ln -sf /opt/node/bin/* "$BIN"/
}

# Microsoft's installer reads the version from global.json. install_location
# lets the hosts that a build produces find .NET without DOTNET_ROOT. The AppHost's
# build runs the Aspire CLI through `dnx`, which it looks for on the PATH.
install_dotnet() {
  curl -fsSL https://dot.net/v1/dotnet-install.sh -o "$DOWNLOADS/dotnet-install.sh"
  bash "$DOWNLOADS/dotnet-install.sh" --jsonfile global.json --install-dir "$DOTNET_ROOT"
  ln -sf "$DOTNET_ROOT/dotnet" "$DOTNET_ROOT/dnx" "$BIN"/
  mkdir -p /etc/dotnet
  echo "$DOTNET_ROOT" >/etc/dotnet/install_location
}

install_just() {
  local -r version=$1
  local -r name="just-$version-x86_64-unknown-linux-musl.tar.gz"
  download_verified "https://github.com/casey/just/releases/download/$version" "$name" SHA256SUMS
  tar -xzf "$DOWNLOADS/$name" -C "$BIN" just
}

install_tofu() {
  local -r version=$1
  local -r name="tofu_${version}_linux_amd64.zip"
  download_verified "https://github.com/opentofu/opentofu/releases/download/v$version" "$name" "tofu_${version}_SHA256SUMS"
  unzip -oq "$DOWNLOADS/$name" tofu -d "$BIN"
}

# The image has Docker Engine, so `podman` runs it, as CONTRIBUTING.md allows,
# through a script that also gives containers the session's CA bundle. Docker Hub
# rate-limits the VM's shared address, so pulls go through Google's mirror of it,
# which serves the same digests.
install_container_runtime() {
  ln -sf "$PWD/tools/podman-on-docker.sh" "$BIN/podman"
  mkdir -p /etc/docker
  echo '{ "registry-mirrors": ["https://mirror.gcr.io"] }' >/etc/docker/daemon.json
}

install_nx() {
  local -r version=$(node --print "require('./package.json').devDependencies.nx")
  npm install --global --no-audit --no-fund "nx@$version"
  link_node_commands
}

# The session's checkout is a fresh clone, so it may not have node_modules, but
# the npm, NuGet, and browser caches outlast it.
warm_caches() {
  npm ci --no-audit --no-fund
  # Sessions look for browsers in /opt/pw-browsers, which this may not have set.
  PLAYWRIGHT_BROWSERS_PATH=${PLAYWRIGHT_BROWSERS_PATH:-/opt/pw-browsers} \
    npm exec --workspace libs/ui -- playwright install --with-deps chromium
  dotnet tool restore
  dotnet restore B2cStarter.slnx
  dotnet dev-certs https --trust || echo "Warning: The HTTPS development certificate isn't trusted." >&2
}

# Downloads a release file and its checksum list, and fails unless they match.
download_verified() {
  local -r base_url=$1 name=$2 checksums=$3
  curl -fsSL "$base_url/$name" -o "$DOWNLOADS/$name"
  curl -fsSL "$base_url/$checksums" -o "$DOWNLOADS/$checksums"
  (cd "$DOWNLOADS" && grep " \*\?$name\$" "$checksums" | sha256sum --check --status) ||
    fail "$name doesn't match its checksum in $checksums."
}

# CI's setup action pins just and OpenTofu, and a test keeps it in step with the
# rest of the repository.
setup_action_version() {
  local -r version=$(sed -n "s/^ *$1: *//p" .github/actions/setup/action.yml)
  [[ -n $version ]] || fail "No $1 in .github/actions/setup/action.yml."
  echo "$version"
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
