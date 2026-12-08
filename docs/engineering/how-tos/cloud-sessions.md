# Cloud sessions

How to set up [Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web) for this repository. Each session runs in a cloud VM whose image has Node, and none of the repository's other tools, so two scripts fill the gap:

- [tools/cloud-setup.sh](../../../tools/cloud-setup.sh) installs mise and the tools it pins, as on a workstation, and warms the package caches.
- [tools/cloud-session-start.sh](../../../tools/cloud-session-start.sh) runs at the start of each session, through the `SessionStart` hook in `.claude/settings.json`. It reruns the setup if a pin has moved, then runs `mise prep`. Outside a cloud session, it does nothing.

## Set up the cloud environment

Edit the environment from the environment menu in a session's title bar:

1. Under **Setup script**, enter:

   ```sh
   bash b2c-starter/tools/cloud-setup.sh
   ```

   It runs from the directory above the checkout. Once it finishes, the VM is snapshotted, and later sessions start from the snapshot.

1. Under **Network access**, choose **Full**. Or choose **Custom**, include the default package managers, and allow these hosts. If the setup's log names another denied host, allow it too.
   - `github.com`, `api.github.com`, `release-assets.githubusercontent.com`
   - `nodejs.org`, `awscli.amazonaws.com`
   - `dot.net`, `builds.dotnet.microsoft.com`, `ci.dot.net`, `api.nuget.org`
   - `cdn.playwright.dev`, `playwright.download.prss.microsoft.com`
   - `mirror.gcr.io`, which serves Docker Hub's images without Docker Hub's rate limit

1. Leave out AWS credentials, SOPS keys, and `workstation-` files, so that a cloud session can't change an environment.

## Differences from a workstation

- `podman` runs the VM's Docker Engine, through [tools/podman-on-docker.sh](../../../tools/podman-on-docker.sh).
- The session's network proxy blocks the GitHub API that `tflint --init` downloads TFLint's AWS ruleset through. So the setup installs the ruleset, and `TFLINT_PLUGIN_CACHE` tells the `tflint` target where to find it.
- The VM's kernel has no IPv6, so the public website's image exits at once, and its image tests skip, saying so. CI runs them.
