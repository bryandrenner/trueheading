#!/usr/bin/env bash
# Stands in for `podman` where Docker Engine runs instead, such as in a Claude
# Code cloud session. Link it onto the PATH as `podman`, as cloud-setup.sh does.
# It passes each command to Docker, and translates the Podman options that the
# repository uses and Docker lacks:
#
# - `image exists` becomes `image inspect`.
# - `save --format docker-archive` drops the option, since that's Docker's only
#   format.
# - `top <container> <descriptors>` becomes `top <container> -o pid,<descriptors>`,
#   without the PID column, which Docker requires.
# - `rm --ignore` drops the option, since Docker's `rm --force` already ignores
#   a missing container.
#
# When SSL_CERT_FILE names a CA bundle, such as one that trusts a proxy that
# intercepts TLS, as a cloud session's does, containers get it too, since they
# don't see the host's:
#
# - `run` mounts it into the container, and points the container's
#   SSL_CERT_FILE at it.
# - `build` passes it as the optional `proxy-ca` build secret, for a
#   Containerfile's step that downloads to mount, as
#   apps/public-website/Containerfile does.

set -euo pipefail

readonly CONTAINER_CA=/run/secrets/proxy-ca

main() {
  if (($# == 0)); then
    exec docker
  fi
  local -r command=$1
  shift

  case $command in
    image)
      if [[ ${1:-} == exists ]]; then
        shift
        docker image inspect "$@" >/dev/null 2>&1
      else
        exec docker image "$@"
      fi
      ;;
    save) save "$@" ;;
    top) top "$@" ;;
    rm) remove "$@" ;;
    run) exec docker run "${run_ca_options[@]}" "$@" ;;
    build) exec docker build "${build_ca_options[@]}" "$@" ;;
    *) exec docker "$command" "$@" ;;
  esac
}

save() {
  local -a args=()
  while (($#)); do
    if [[ $1 == --format && ${2:-} == docker-archive ]]; then
      shift 2
    elif [[ $1 == --format=docker-archive ]]; then
      shift
    else
      args+=("$1")
      shift
    fi
  done
  exec docker save "${args[@]}"
}

remove() {
  local -a args=()
  local arg
  for arg; do
    if [[ $arg != --ignore ]]; then
      args+=("$arg")
    fi
  done
  exec docker rm "${args[@]}"
}

top() {
  local -r container=$1
  shift
  if (($# == 0)); then
    exec docker top "$container"
  fi
  local descriptors
  descriptors=$(IFS=,; echo "$*")
  docker top "$container" -o "pid,$descriptors" | sed -E 's/^ *[^ ]+ +//'
}

if [[ -n ${SSL_CERT_FILE:-} && -f $SSL_CERT_FILE ]]; then
  run_ca_options=(--volume "$SSL_CERT_FILE:$CONTAINER_CA:ro" --env "SSL_CERT_FILE=$CONTAINER_CA")
  build_ca_options=(--secret "id=proxy-ca,src=$SSL_CERT_FILE")
else
  run_ca_options=()
  build_ca_options=()
fi

main "$@"
