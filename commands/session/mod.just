# just can't depend on a recipe in a sibling module, so this declares it as a
# submodule too. It's private, so that it isn't listed twice.
[private]
mod machine '../machine'

# Starts Podman and signs in to AWS, unless they already are. --quiet prints nothing if they are.
[no-exit-message]
up *flags: (machine::check "--quiet") start-podman sign-in-to-aws
    @[ "{{ flags }}" = --quiet ] || echo "==> The session is up"

# On Linux, Podman runs containers without a virtual machine, and Docker Engine,
# through a `podman` symlink, has none either.
[private]
[no-exit-message]
start-podman:
    @[ "$(uname)" != Darwin ] \
        || ! podman --version | grep -q '^podman' \
        || [ "$(podman machine inspect --format '{{{{.State}}')" = running ] \
        || { echo "==> Starting the Podman machine"; podman machine start --quiet; }

# Only operators have this profile, so it's not a problem to be without it. See
# docs/bootstrap.md.
[private]
[no-exit-message]
sign-in-to-aws:
    @! aws configure list-profiles | grep -qx b2c-starter-dev \
        || aws sts get-caller-identity --profile b2c-starter-dev >/dev/null 2>&1 \
        || aws sso login --sso-session b2c-starter
