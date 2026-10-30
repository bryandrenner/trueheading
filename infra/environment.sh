#!/usr/bin/env bash
# Brings an environment's hourly-charged layers up or down, each in its turn,
# so that tearing them down while no one's using the environment is one
# command. The layers before them, such as dns and cost-alerts, are left alone.
# OpenTofu still shows each plan, and asks before changing anything. See
# docs/infrastructure.md.
#
# Usage, from anywhere in the repository:
#
#   infra/environment.sh down dev
#   infra/environment.sh up dev

set -euo pipefail

# In the order they're applied, and the reverse of the order they're destroyed.
readonly hourly_charged_layers=(network platform)

main() {
  if [[ $# -ne 2 || ! $1 =~ ^(up|down)$ ]]; then
    fail "Usage: infra/environment.sh up|down <environment>"
  fi

  local -r direction=$1
  local -r environment=$2

  # Also keeps the name safe to put in the commands that sops runs.
  if [[ ! $environment =~ ^[a-z][a-z0-9]*$ ]]; then
    fail "The environment's name must be lowercase letters and digits, starting with a letter, such as dev."
  fi

  cd "$(dirname "$0")/.."

  local -r secrets_file="secrets/${environment}.enc.yaml"
  if [[ ! -f $secrets_file ]]; then
    fail "There's no ${secrets_file}. See Secrets in CONTRIBUTING.md."
  fi

  export AWS_PROFILE="${AWS_PROFILE:-b2c-starter-repo-${environment}}"
  if ! aws sts get-caller-identity >/dev/null; then
    fail "Can't reach AWS as ${AWS_PROFILE}. Sign in with: aws sso login --sso-session b2c-starter-repo"
  fi

  if [[ $direction == up ]]; then
    for layer in "${hourly_charged_layers[@]}"; do
      run_tofu "$secrets_file" "$environment" "$layer" apply
    done
    # The platform's registries come back empty, and its services start on a
    # placeholder image, so nothing is served until a rollout.
    echo "==> To serve the deployables again, roll out main: gh workflow run deploy.yml --ref main"
  else
    for ((index = ${#hourly_charged_layers[@]} - 1; index >= 0; index--)); do
      run_tofu "$secrets_file" "$environment" "${hourly_charged_layers[index]}" destroy
    done
  fi
}

run_tofu() {
  local -r secrets_file=$1 environment=$2 layer=$3 command=$4

  echo "==> ${command} ${layer} in ${environment}"
  sops exec-env "$secrets_file" "tofu -chdir=infra/${layer} init -input=false -var-file=${environment}.tfvars"
  sops exec-env "$secrets_file" "tofu -chdir=infra/${layer} ${command} -var-file=${environment}.tfvars"
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
