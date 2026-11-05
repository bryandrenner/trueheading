#!/usr/bin/env bash
# Readies a Claude Code cloud session: reprovisions the VM if a pinned version
# has moved since its snapshot, starts Docker, which a snapshot doesn't keep
# running, and restores dependencies into the fresh checkout. The SessionStart
# hook in .claude/settings.json runs it. Elsewhere it does nothing. See Cloud
# agent sessions, in CONTRIBUTING.md.

set -euo pipefail

readonly SETUP_LOG=/tmp/cloud-setup.log

main() {
  if [[ ${CLAUDE_CODE_REMOTE:-} != true ]]; then
    exit 0
  fi

  cd "$(dirname "$0")/.."
  # Commands the setup installs, in case this shell's PATH predates them.
  export PATH="/root/.local/bin:$PATH"

  if ! node tools/commands/src/machine-check.ts --quiet >/dev/null 2>&1; then
    echo "==> Provisioning the toolchain, since it doesn't match the repository's pins. Its log is in $SETUP_LOG."
    bash tools/cloud-setup.sh >"$SETUP_LOG" 2>&1 ||
      fail "Provisioning failed. See $SETUP_LOG."
  fi

  start_docker
  just catchup --quiet
}

start_docker() {
  if docker info >/dev/null 2>&1; then
    return
  fi
  (setsid dockerd >/tmp/dockerd.log 2>&1 </dev/null &)
  for _ in {1..30}; do
    if docker info >/dev/null 2>&1; then
      return
    fi
    sleep 0.5
  done
  echo "Warning: Docker didn't start, so checks that need containers will fail. See /tmp/dockerd.log." >&2
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
