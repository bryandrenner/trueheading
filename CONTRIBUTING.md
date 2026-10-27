# Contributing

This document is for every contributor, human or agent. Agents start from [AGENTS.md](AGENTS.md), which points here, so keep instructions in this document rather than in agent instruction files.

- [Quick start](#quick-start)
  - [One-time workstation setup](#one-time-workstation-setup)
  - [After switching to a different commit](#after-switching-to-a-different-commit)
- [Common tasks](#common-tasks)
- [Continuous integration](#continuous-integration)
  - [One-time repository setup](#one-time-repository-setup)
- [Uncommon Tasks](#uncommon-tasks)

## Quick start

### One-time workstation setup

This repository's dev setup is tuned for macOS, Bash, and Visual Studio Code. It is likely compatible, though less convenient, with other OSes and editors.

1. **Install Node.**

   See [.nvmrc](.nvmrc) for the required Node version.

   It is recommended to install Node through a version manager like [nvm](https://github.com/nvm-sh/nvm).

### After switching to a different commit

1. **Confirm the correct Node version is active.**

   If using `nvm`:

   ```sh
   nvm use
   ```

2. **Restore dependencies.**

   ```sh
   npm install
   ```

## Common tasks

Both check commands run through [Nx](https://nx.dev/docs), the same way locally and in CI. A check whose inputs haven't changed replays its result from the local Nx cache. `npx nx report` shows where the cache is.

**Run quick checks:**

These checks run fast and are suitable to run frequently during development.

```sh
npm test
```

This includes type-checking and linting.

<!-- TBD unit testing -->

**Run all checks:**

These checks are more thorough, run more slowly, and are suitable to run before pushing.

```sh
npm run ci
```

This includes type-checking and stricter linting, which fails on any warning.

Format-checking is omitted, because formatting runs automatically on commit.

<!-- TBD unit testing, bundling, integration/E2E testing -->

**Clear the Nx cache:**

```sh
npx nx reset
```

This also stops the Nx daemon. Use it when a cached result looks stale.

## Continuous integration

The [CI workflow](.github/workflows/ci.yml) runs `npm run ci` on every pull request, and on every commit to `main`. Its result shows on the pull request as the **Verify** check.

Keep build logic out of workflows. A workflow step calls an npm script or an Nx target, so that the checks run the same way locally, and the workflows port to another CI service. Pin each action by its full commit SHA, with the release tag in a comment.

### One-time repository setup

An administrator requires the check before merging, in the repository's settings on GitHub. This is a manual step, since the setting isn't stored in the repository.

1. In **Settings** > **Rules** > **Rulesets**, create a branch ruleset targeting the default branch.
2. Turn on **Require status checks to pass**, and add the **Verify** check, from GitHub Actions.

A required check also rejects direct pushes to `main`, since a pushed commit has no result yet. Add anyone who still pushes directly to the ruleset's bypass list. Rulesets on a private repository need a paid GitHub plan.

See GitHub's [guide to creating rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository).

## Uncommon Tasks

**Upgrade Prettier:**

> [!WARNING]
> [Prettier's documentation](https://prettier.io/docs/install) warns, "We change how code is formatted in each release! It’s important to have a locked down version of Prettier in your `package.json`."
>
> It is recommended to upgrade Prettier _and reformats all files_ in a dedicated commit. Otherwise future file changes may result in unrelated formatting changes.

1. Upgrade Prettier.

   ```sh
   npm install --save-dev --save-exact prettier@latest
   ```

2. Reformat all files.

   ```sh
   npx prettier --write .
   ```

   This only occasionally results in changes. Prettier is trustworthy, so those changes are safe.

**Type-check:**

```sh
npx nx typecheck workspace
```

This is performed as a part of `npm test` and `npm run ci`.

**Lint:**

```sh
npx nx lint workspace
```

This is performed as a part of `npm test`.

Strict:

```sh
npx nx lint workspace --configuration ci
```

This is performed as a part of `npm run ci`.

**Check formatting:**

```sh
npx prettier --check .
```

Formatting is performed automatically on commit.

**Upgrade Nx:**

```sh
npx nx migrate latest
npx nx migrate --run-migrations
```

See [Nx's guide to updating dependencies](https://nx.dev/docs/features/automate-updating-dependencies). Then check whether `package.json` still needs its `overrides` entry for `undici`. Nx 24.0.2 pins a vulnerable `undici`, so the entry lifts it to a patched version. Once `npm ls undici` shows that Nx's own pin is patched, remove the entry.

Nx's install script is denied in `package.json`'s `allowScripts`. It only updates the Nx Cloud client, which this repository doesn't use.
