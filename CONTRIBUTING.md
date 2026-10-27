# Contributing

This document is for every contributor, human or agent. Agents start from [AGENTS.md](AGENTS.md), which points here, so keep instructions in this document rather than in agent instruction files.

- [Quick start](#quick-start)
  - [One-time workstation setup](#one-time-workstation-setup)
  - [After switching to a different commit](#after-switching-to-a-different-commit)
- [Common tasks](#common-tasks)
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
