#!/usr/bin/env bash
# Merges B2C Starter's main into the current branch, and keeps the B2C Starter docs
# that Trueheading deleted deleted. Git stops on a deleted doc that upstream changed,
# with a modify/delete conflict, and adds one that upstream added, so this removes
# both. Trueheading's own files in the same folders, such as its proposals, stay. It
# stops before committing, so that you can resolve any other conflicts, and verify.
# CONTRIBUTING.md's "Merging from B2C Starter" says what comes next.
#
# Usage:
#
#   tools/merge-upstream.sh

set -euo pipefail

# Where B2C Starter keeps the docs that Trueheading deleted. Keep in step with
# skipPathPatterns, in .remarkrc.json.
readonly DELETED_DOCS=('docs/upcoming-*' docs/product docs/engineering/proposals)

main() {
  cd "$(dirname "$0")/.."

  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo 'Commit or stash your changes first.' >&2
    exit 1
  fi

  git fetch upstream

  # A conflict fails the merge, but leaves it open to resolve, as MERGE_HEAD shows.
  git merge --no-ff --no-commit upstream/main || true
  if ! git rev-parse --quiet --verify MERGE_HEAD >/dev/null; then
    exit 0
  fi

  remove_upstream_docs
  git status --short
  echo 'Resolve any conflicts left, run CI=true mise verify, then git commit.'
}

# Removes each file in the deleted docs' paths that the branch didn't have before the
# merge. Git lists a conflicted file once per stage, hence `sort -u`.
remove_upstream_docs() {
  local path
  git ls-files -- "${DELETED_DOCS[@]}" | sort -u | while IFS= read -r path; do
    if ! git cat-file -e "HEAD:$path" 2>/dev/null; then
      git rm --force --quiet -- "$path"
    fi
  done
}

main "$@"
