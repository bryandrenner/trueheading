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

This includes type-checking and stricter linting.

Format-checking is omitted, because formatting runs automatically on commit.

<!-- TBD unit testing, bundling, integration/E2E testing -->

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
npx tsc
```

This is performed as a part of `npm test` and `npm run ci`.

**Lint:**

```sh
npx eslint
```

This is performed as a part of `npm test` and `npm run ci`.

Strict:

```sh
CI=true npx eslint --max-warnings 0
```

This is performed as a part of `npm run ci`.

**Check formatting:**

```sh
npx prettier --check .
```

Formatting is performed automatically on commit.
