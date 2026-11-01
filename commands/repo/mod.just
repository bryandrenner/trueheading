# just can't depend on a recipe in a sibling module, so this declares it as a
# submodule too. It's private, so that it isn't listed twice.
[private]
mod machine '../machine'

# Failing to trust the certificate is only a warning, since everything still
# runs, and the browser warns about the dashboard. Trust also varies by Linux
# distribution, and only macOS is tested. --trust is never quiet, since it says
# why the workstation is about to ask for a password.

# Trusts the HTTPS development certificate, unless it already is. --quiet prints nothing if it is.
[no-exit-message]
wire *flags: (machine::check "--quiet")
    @dotnet dev-certs https --check --trust {{flags}} \
        || dotnet dev-certs https --trust \
        || echo "Warning: The HTTPS development certificate isn't trusted, so the browser warns about the Aspire dashboard. See One-time workstation setup, in CONTRIBUTING.md." >&2
