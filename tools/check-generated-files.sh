#!/usr/bin/env bash
# Fails if files that a build generates differ from what git has, so that a
# change to them can't skip review. Run it after the build that regenerates
# them, as the API's `check-generated` Nx target does. It compares them with the
# index, not with HEAD, so locally, staging them is enough; in CI, the index is
# the commit. See "Change the API's contract", in
# docs/engineering/how-tos/local-development.md.
#
# Usage, from anywhere in the repository, with paths from its root:
#
#   tools/check-generated-files.sh apps/api/openapi

set -euo pipefail

main() {
  if [[ $# -eq 0 ]]; then
    fail "Usage: tools/check-generated-files.sh <path>..."
  fi

  cd "$(dirname "$0")/.."

  local -r untracked=$(git ls-files --others --exclude-standard -- "$@")
  if git diff --quiet -- "$@" && [[ -z $untracked ]]; then
    exit 0
  fi

  echo "The build regenerated these files, and they differ from what git has:" >&2
  git diff --stat -- "$@" >&2
  if [[ -n $untracked ]]; then
    echo "$untracked" | sed 's/^/ new: /' >&2
  fi
  fail "Review the changes with 'git diff -- $*', then stage and commit them."
}

fail() {
  echo "$1" >&2
  exit 1
}

main "$@"
