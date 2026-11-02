#!/usr/bin/env bash
# Rolls out HEAD's image of a deployable to its service in an environment, and
# waits until the service is stable. The `roll-out` Nx target runs it, after
# pushing the image. See CONTRIBUTING.md.
#
# OpenTofu owns each task definition's shape (see the deployable's infra/
# folder, such as apps/public-website/infra). A rollout registers a copy of the family's latest revision, with only the deployable's
# container image changed, and points the service at it. If the service
# already runs exactly that, it registers and changes nothing, so running it
# again for the same commit only waits and checks.
#
# If the rollout's tasks keep failing, ECS rolls the service back to the last
# version that completed, which keeps serving, and this fails.
#
# Needs jq. Usage, from anywhere in the repository, with AWS credentials for
# the environment's account:
#
#   tools/deploy/roll-out.sh public-website dev

set -euo pipefail

readonly timeout_seconds=900
readonly poll_interval_seconds=15

# The fields that describe-task-definition returns, but register-task-definition
# doesn't accept.
readonly registrable='del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy, .deregisteredAt)'

# Sets the image of the container named `$container`, which must be the only
# one by that name. Other containers, such as sidecars, are left alone.
# shellcheck disable=SC2016 # jq's own variables, not the shell's.
readonly with_image='
  if ([.containerDefinitions[] | select(.name == $container)] | length) != 1
  then error("The task definition has no container named \($container).")
  else .containerDefinitions |= map(if .name == $container then .image = $image else . end)
  end'

main() {
  if [[ $# -ne 2 ]]; then
    fail "Usage: tools/deploy/roll-out.sh <deployable> <environment>"
  fi

  local -r deployable=$1 environment=$2
  if [[ ! $deployable =~ ^[a-z][a-z0-9-]*$ ]]; then
    fail "The deployable's name must be its Nx project's name, such as public-website."
  fi
  if [[ ! $environment =~ ^[a-z][a-z0-9]*$ ]]; then
    fail "The environment's name must be lowercase letters and digits, starting with a letter, such as dev."
  fi
  if ! command -v jq >/dev/null; then
    fail "This needs jq. Install it, such as with: brew install jq"
  fi

  cd "$(dirname "$0")/../.."

  # Named as infra/platform and the deployable's infra/ folder name them.
  local -r cluster="b2c-starter-${environment}"
  local -r service="${cluster}-${deployable}"
  local -r family=$service

  local -r commit=$(git rev-parse HEAD)
  local repository_uri
  repository_uri=$(aws ecr describe-repositories --repository-names "b2c-starter-${deployable}" --query 'repositories[0].repositoryUri' --output text)
  local -r image="${repository_uri}:${commit}"

  local current_arn
  current_arn=$(aws ecs describe-services --cluster "$cluster" --services "$service" --query 'services[0].taskDefinition' --output text)
  if [[ $current_arn == None ]]; then
    fail "There's no service ${service} in the cluster ${cluster}. Apply apps/${deployable}/infra first (see docs/infrastructure.md)."
  fi

  local wanted
  wanted=$(task_definition "$family" | jq --arg container "$deployable" --arg image "$image" "${registrable} | ${with_image}")
  readonly wanted
  local current
  current=$(task_definition "$current_arn" | jq "$registrable")
  readonly current

  local target_arn
  if jq --null-input --exit-status --argjson wanted "$wanted" --argjson current "$current" '$wanted == $current' >/dev/null; then
    echo "==> ${service} already runs ${image}"
    target_arn=$current_arn
  else
    echo "==> Registering a task definition for ${image}"
    target_arn=$(aws ecs register-task-definition \
      --cli-input-json "$wanted" \
      --tags "key=Project,value=b2c-starter" "key=Environment,value=${environment}" "key=ManagedBy,value=deploy-workflow" \
      --query 'taskDefinition.taskDefinitionArn' --output text)

    echo "==> Rolling out ${target_arn} to ${service}"
    aws ecs update-service --cluster "$cluster" --service "$service" --task-definition "$target_arn" >/dev/null
  fi
  readonly target_arn

  wait_until_stable "$cluster" "$service" "$target_arn"
}

task_definition() {
  aws ecs describe-task-definition --task-definition "$1" --query 'taskDefinition' --output json
}

# Polls the service until its rollout of the task definition completes, and
# the previous version's tasks are gone. Fails as soon as the rollout fails, or
# the service turns to another task definition, such as by rolling back.
wait_until_stable() {
  local -r cluster=$1 service=$2 target_arn=$3
  local -r deadline=$((SECONDS + timeout_seconds))

  echo "==> Waiting until ${service} is stable"
  while true; do
    local status primary_arn rollout_state deployments running desired
    # shellcheck disable=SC2016 # JMESPath's literal backticks.
    status=$(
      aws ecs describe-services --cluster "$cluster" --services "$service" --output text \
        --query 'services[0].[deployments[?status==`PRIMARY`] | [0].taskDefinition, deployments[?status==`PRIMARY`] | [0].rolloutState, length(deployments), runningCount, desiredCount]'
    )
    read -r primary_arn rollout_state deployments running desired <<<"$status"

    if [[ $primary_arn != "$target_arn" ]]; then
      fail_with_events "$cluster" "$service" "The rollout failed, and ${service} rolled back to ${primary_arn}."
    fi
    if [[ $rollout_state == FAILED ]]; then
      fail_with_events "$cluster" "$service" "The rollout of ${target_arn} failed."
    fi
    if [[ $rollout_state == COMPLETED && $deployments -eq 1 && $running -eq $desired ]]; then
      echo "==> ${service} is stable, with ${running} of ${desired} tasks running ${target_arn}"
      return
    fi
    if ((SECONDS >= deadline)); then
      fail_with_events "$cluster" "$service" "${service} wasn't stable within ${timeout_seconds} seconds."
    fi

    echo "    ${rollout_state}: ${running} of ${desired} tasks running, ${deployments} deployments"
    sleep "$poll_interval_seconds"
  done
}

# Shows the service's latest events, which say why tasks failed to start or
# were found unhealthy, before failing.
fail_with_events() {
  local -r cluster=$1 service=$2 message=$3

  echo "==> ${service}'s latest events:" >&2
  aws ecs describe-services --cluster "$cluster" --services "$service" --output text \
    --query 'services[0].events[:10].[createdAt, message]' >&2 || true
  fail "$message"
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
