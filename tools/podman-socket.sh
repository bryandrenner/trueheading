#!/usr/bin/env bash
# Points `podman` at its machine's socket, on macOS. mise.toml sources this, each
# time that mise sets up the environment, so it's quick, and never fails.
#
# By default, each `podman` command there opens an SSH connection to the machine,
# whose SSH server refuses connections at random once 10 are being opened. A full
# verify opens over 40 in a second, so now and then a command would fail with
# "Cannot connect to Podman". Podman forwards the socket through one connection,
# which they all share.
#
# Elsewhere, CONTAINER_HOST has to stay unset, rather than empty, since Podman on
# Linux would then look for a remote service. It stays unset without a machine
# too, such as where `podman` is a symlink to Docker.

if [[ -z ${CONTAINER_HOST:-} && $(uname) == Darwin ]]; then
  if podman_socket=$(podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}' 2>/dev/null) &&
    [[ -n $podman_socket ]]; then
    export CONTAINER_HOST="unix://$podman_socket"
  fi
  unset podman_socket
fi
