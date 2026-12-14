#!/usr/bin/env bash
# Checks that every file is formatted, as `mise format` formats them, changing
# nothing. The commit hook formats what a commit changes, but a commit can skip it,
# such as one that a CMS makes. Shell scripts have no formatter here, so this checks
# only that Bash can parse each. The `check-format` Nx target runs it.
#
# Usage:
#
#   tools/check-format.sh

set -euo pipefail

main() {
  cd "$(dirname "$0")/.."

  # Runs them all, rather than stopping at the first failure, to report every file.
  local unformatted=false unparsed=false
  prettier --check . || unformatted=true
  dotnet csharpier check . || unformatted=true
  # By folder, since `-recursive` over `apps` would descend into each project's
  # `node_modules`.
  tofu fmt -check -recursive infra apps/*/infra || unformatted=true
  shell_scripts_parse || unparsed=true

  if [[ $unformatted == true ]]; then
    echo "Problem: The files above aren't formatted, or don't parse. Format them with: mise format" >&2
  fi
  if [[ $unparsed == true ]]; then
    echo "Problem: Bash can't parse the scripts above. Fix them by hand." >&2
  fi
  [[ $unformatted == false && $unparsed == false ]]
}

# Every script that Git tracks or would, skipping any deleted.
shell_scripts_parse() {
  local path passed=true
  while IFS= read -r path; do
    if [[ -e $path ]] && ! bash -n "$path"; then
      passed=false
    fi
  done < <(git ls-files --cached --others --exclude-standard '*.sh')
  [[ $passed == true ]]
}

main "$@"
