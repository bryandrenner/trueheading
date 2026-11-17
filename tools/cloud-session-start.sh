#!/usr/bin/env bash
# Readies a Claude Code cloud session: reprovisions the VM if a pinned version
# has moved since its snapshot, gives the session's commands mise's environment,
# starts Docker, which a snapshot doesn't keep running, and restores dependencies
# into the fresh checkout. The SessionStart hook in .claude/settings.json runs it.
# Elsewhere it does nothing. See Cloud agent sessions, in CONTRIBUTING.md.

set -euo pipefail

readonly SETUP_LOG=/tmp/cloud-setup.log
readonly DOCKERD_LOG=/tmp/dockerd.log
readonly DOCKERD_ATTEMPTS=3
readonly DOCKER_WAIT_SECONDS=90

main() {
  if [[ ${CLAUDE_CODE_REMOTE:-} != true ]]; then
    exit 0
  fi

  cd "$(dirname "$0")/.."
  # Commands the setup installs, in case this shell's PATH predates them.
  export PATH="/root/.local/bin:$PATH"

  if ! provisioned; then
    echo "==> Provisioning the toolchain, since it doesn't match the repository's pins or setup. Its log is in $SETUP_LOG."
    bash tools/cloud-setup.sh >"$SETUP_LOG" 2>&1 ||
      fail "Provisioning failed. See $SETUP_LOG."
  fi

  use_mise_environment
  start_docker
  just catchup --quiet
}

# Whether machine-check, under mise's environment, finds every pinned tool
# installed, and the setup's `podman` link is the one it makes now, which
# machine-check doesn't look at, since it's particular to cloud sessions. It
# avoids `mise exec`, which would install a missing tool without the lockfile.
provisioned() {
  command -v mise >/dev/null &&
    mise trust --quiet &&
    (eval "$(mise env --shell bash)" && node tools/commands/src/machine-check.ts --quiet) >/dev/null 2>&1 &&
    [[ $(readlink /root/.local/bin/podman) == "$PWD/tools/podman-on-docker.sh" ]]
}

# This shell, and every command the session runs later, through the file that
# Claude Code sources before each, gets the pinned tools, and node_modules/.bin,
# on the PATH, rather than the image's own Node.
use_mise_environment() {
  local -r environment=$(mise env --shell bash)
  eval "$environment"
  if [[ -n ${CLAUDE_ENV_FILE:-} ]]; then
    echo "$environment" >>"$CLAUDE_ENV_FILE"
  fi
}

# After a VM restart, containerd can take longer to start than dockerd's
# 15-second limit, and dockerd exits. Once containerd is up, a fresh dockerd
# reuses it and starts at once, so a dockerd that exits is started again, up to
# DOCKERD_ATTEMPTS times, within DOCKER_WAIT_SECONDS in all.
start_docker() {
  if docker info >/dev/null 2>&1; then
    return
  fi
  local attempts=0 deadline=$((SECONDS + DOCKER_WAIT_SECONDS))
  : >"$DOCKERD_LOG"
  while ((SECONDS < deadline)); do
    if ! dockerd_alive; then
      if ((attempts == DOCKERD_ATTEMPTS)); then
        break
      fi
      attempts=$((attempts + 1))
      echo "==> Starting dockerd, attempt $attempts of $DOCKERD_ATTEMPTS, at $(date -u +%FT%TZ)" >>"$DOCKERD_LOG"
      (setsid dockerd >>"$DOCKERD_LOG" 2>&1 </dev/null &)
    fi
    sleep 0.5
    if docker info >/dev/null 2>&1; then
      return
    fi
  done
  echo "Warning: Docker didn't start, so checks that need containers will fail. See $DOCKERD_LOG." >&2
}

# The VM's init doesn't reap orphans promptly, so a dockerd that has exited can
# linger as a zombie. Only a live state counts.
dockerd_alive() {
  pgrep -x --runstates D,I,R,S dockerd >/dev/null
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
