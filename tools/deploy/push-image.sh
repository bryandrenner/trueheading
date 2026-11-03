#!/usr/bin/env bash
# Pushes a deployable's image, as `nx package` built it for HEAD, to the
# deployable's registry in the environment's account, tagged with HEAD's full
# SHA. Tags are immutable, so if the registry already has the tag, it pushes
# nothing. The `push-image` Nx target runs it, after testing and scanning the
# image. See CONTRIBUTING.md.
#
# Usage, from anywhere in the repository, with AWS credentials for the
# environment's account:
#
#   tools/deploy/push-image.sh public-website

set -euo pipefail

main() {
  if [[ $# -ne 1 ]]; then
    fail "Usage: tools/deploy/push-image.sh <deployable>"
  fi

  local -r deployable=$1
  if [[ ! $deployable =~ ^[a-z][a-z0-9-]*$ ]]; then
    fail "The deployable's name must be its Nx project's name, such as public-website."
  fi

  cd "$(dirname "$0")/../.."

  # `nx package` includes uncommitted changes, though the tag names only HEAD.
  # Once pushed, the tag would name those changes for good.
  if [[ -n $(git status --porcelain) ]]; then
    fail "The working tree has uncommitted changes, which the image may include. Commit or stash them, then build the image again."
  fi

  local -r commit=$(git rev-parse HEAD)
  local -r repository="b2c-starter-${deployable}"
  local -r local_image="${repository}:${commit}"

  local architecture
  architecture=$(podman image inspect --format '{{.Architecture}}' "$local_image") ||
    fail "Podman has no image ${local_image}. Build it with: npx nx package ${deployable}"
  # The services run on x86-64 (see each deployable's infra/ folder), which
  # CI's runners build for. An image built on an Arm workstation would never start.
  if [[ $architecture != amd64 ]]; then
    fail "${local_image} is built for ${architecture}, but the services run on amd64. Push it from the deploy workflow instead."
  fi

  local repository_uri
  repository_uri=$(aws ecr describe-repositories --repository-names "$repository" --query 'repositories[0].repositoryUri' --output text)
  readonly repository_uri

  if is_pushed "$repository" "$commit"; then
    echo "==> ${repository_uri}:${commit} is already pushed"
    return
  fi

  # A throwaway credentials file, so the registry's token doesn't outlive the
  # push in Podman's own. Podman reads it before logging in, and rejects an
  # empty file as invalid JSON, so it starts as an empty object.
  local -r auth_file=$(mktemp)
  # shellcheck disable=SC2064 # Expands now, while the local is in scope.
  trap "rm -f '${auth_file}'" EXIT
  printf '{}' >"$auth_file"

  echo "==> Pushing ${repository_uri}:${commit}"
  aws ecr get-login-password |
    podman login --authfile "$auth_file" --username AWS --password-stdin "${repository_uri%%/*}"
  podman push --authfile "$auth_file" "$local_image" "${repository_uri}:${commit}"
}

is_pushed() {
  local -r repository=$1 tag=$2
  local output

  if output=$(aws ecr describe-images --repository-name "$repository" --image-ids "imageTag=${tag}" 2>&1); then
    return 0
  elif [[ $output == *ImageNotFoundException* ]]; then
    return 1
  else
    fail "$output"
  fi
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
