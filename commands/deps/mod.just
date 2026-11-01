set working-directory := '../..'

# just can't depend on a recipe in a sibling module, so this declares it as a
# submodule too. It's private, so that it isn't listed twice.
[private]
mod machine '../machine'

alias install := restore

# npm comes first, since it fails early if the active Node is incompatible with
# package.json's `engines`, because .npmrc sets `engine-strict`. It does so even
# when the packages are already up to date, and before it changes anything.

# Installs what the lockfiles record. --quiet prints nothing if it's already installed.
[no-exit-message]
restore *flags: (machine::check "--quiet")
    @npm install --no-audit --no-fund {{ if flags == "--quiet" { ">/dev/null" } else { "" } }}
    @dotnet tool restore {{ if flags == "--quiet" { ">/dev/null" } else { "" } }}
    @dotnet restore B2cStarter.slnx {{ if flags == "--quiet" { "--verbosity quiet" } else { "" } }}
