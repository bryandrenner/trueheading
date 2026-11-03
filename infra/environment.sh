#!/usr/bin/env bash
# Brings an environment's hourly-charged configurations up or down, each in its
# turn, so that tearing them down while no one's using the environment is one
# command. The ones before them, such as dns and cost-alerts, are left alone.
# OpenTofu still shows each plan, and asks before changing anything. See
# docs/infrastructure.md.
#
# Usage, from anywhere in the repository:
#
#   infra/environment.sh down dev
#   infra/environment.sh up dev

set -euo pipefail

# In the order they're applied, and the reverse of the order they're destroyed.
# Each deployable's configuration uses the platform's resources, and its rules
# reference the platform's security groups, so it's applied after the platform,
# and destroyed before it.
readonly hourly_charged_configurations=(infra/network infra/platform apps/api/infra apps/public-website/infra)

main() {
  if [[ $# -ne 2 || ! $1 =~ ^(up|down)$ ]]; then
    fail "Usage: infra/environment.sh up|down <environment>"
  fi

  local -r direction=$1
  local -r environment=$2

  cd "$(dirname "$0")/.."

  export DEPLOY_ENV=$environment
  if ! node tools/commands/src/ops-check.ts --quiet; then
    exit 1
  fi

  if [[ $direction == up ]]; then
    for configuration in "${hourly_charged_configurations[@]}"; do
      node tools/commands/src/tofu.ts apply "$configuration"
    done
    # Each deployable's registry comes back empty, and its service starts on a
    # placeholder image, so nothing is served until a rollout.
    echo "==> To serve the deployables again, roll out main: gh workflow run deploy.yml --ref main"
  else
    for ((index = ${#hourly_charged_configurations[@]} - 1; index >= 0; index--)); do
      node tools/commands/src/tofu.ts destroy "${hourly_charged_configurations[index]}"
    done
  fi
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
