#!/usr/bin/env bash
# Provisions a Claude Code cloud session's VM with mise, and through it the
# repository's toolchain, at the versions the repository pins, and warms its
# package caches. The cloud environment's setup script runs it as root, from the
# directory above the checkout, and the VM is snapshotted afterward.
# cloud-session-start.sh runs it again if a pin has moved since. See
# docs/engineering/how-tos/cloud-sessions.md.
#
# Usage:
#
#   bash b2c-starter/tools/cloud-setup.sh

set -euo pipefail

# For mise and `podman`. It's on the image's PATH, and /usr/local/bin isn't.
readonly BIN=/root/.local/bin

# Where TFLint's plugins are installed, which cloud-session-start.sh gives the
# `tflint` target, through TFLINT_PLUGIN_CACHE.
readonly TFLINT_PLUGINS=/root/.cache/b2c-starter/tflint-plugins

main() {
  cd "$(dirname "$0")/.."
  mkdir -p "$BIN"
  export PATH="$BIN:$PATH"
  DOWNLOADS=$(mktemp -d)
  trap 'rm -rf "$DOWNLOADS"' EXIT

  install_mise "$(setup_action_version version)"
  install_tools
  install_container_runtime
  install_tflint_plugins
  warm_caches
}

install_mise() {
  local -r version=$1
  local -r name="mise-v$version-linux-x64.tar.gz"
  download_verified "https://github.com/jdx/mise/releases/download/v$version" "$name" SHASUMS256.txt
  tar -xzf "$DOWNLOADS/$name" -C "$DOWNLOADS" mise/bin/mise
  install "$DOWNLOADS/mise/bin/mise" "$BIN"/
}

# Installs what mise.lock records, checking each download. The image sets
# DOTNET_ROOT, so mise installs the .NET SDK there, with `dnx`, through which the
# AppHost's build fetches the Aspire CLI. install_location lets the hosts that a
# build produces find .NET without DOTNET_ROOT.
install_tools() {
  mise trust --quiet
  mise install --locked
  eval "$(mise env --shell bash)"
  mkdir -p /etc/dotnet
  realpath "$(mise where dotnet)" >/etc/dotnet/install_location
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

# TFLint's `--init` looks each plugin's release up through the GitHub API, which
# the session's network proxy lets reach only the session's own repositories. So
# the AWS ruleset, at the version that infra/.tflint.hcl pins, is installed where
# TFLint looks for it, from its release's files, which download directly, checked
# against the release's checksums. Then `--init` finds it, and needs no network.
install_tflint_plugins() {
  local -r version=$(tflint_aws_ruleset_version)
  local -r name=tflint-ruleset-aws_linux_amd64.zip
  local -r directory="$TFLINT_PLUGINS/github.com/terraform-linters/tflint-ruleset-aws/$version"
  download_verified \
    "https://github.com/terraform-linters/tflint-ruleset-aws/releases/download/v$version" \
    "$name" checksums.txt
  rm -rf "$TFLINT_PLUGINS"
  mkdir -p "$directory"
  unzip -q "$DOWNLOADS/$name" tflint-ruleset-aws -d "$directory"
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
  (cd "$DOWNLOADS" && grep -E " (\*|\./)?$name\$" "$checksums" | sha256sum --check --status) ||
    fail "$name doesn't match its checksum in $checksums."
}

# CI's setup action pins mise, and a test keeps it in step with mise.toml.
setup_action_version() {
  local -r version=$(sed -n "s/^ *$1: *//p" .github/actions/setup/action.yml)
  [[ -n $version ]] || fail "No $1 in .github/actions/setup/action.yml."
  echo "$version"
}

# The AWS ruleset's version, in its `plugin "aws"` block.
tflint_aws_ruleset_version() {
  local -r version=$(sed -n '/^plugin "aws"/,/^}/s/^ *version *= *"\(.*\)"/\1/p' infra/.tflint.hcl)
  [[ -n $version ]] || fail "No version for the AWS ruleset in infra/.tflint.hcl."
  echo "$version"
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
