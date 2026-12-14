# Agent instructions

This file points to the repository's docs. They're written for every contributor, human or agent, so this file doesn't repeat them.

## Read first

- [README.md](README.md): what the product is, and its domain terms, such as user, team, membership, and staff.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, commands, and how to work in the repository. Its [Docs](CONTRIBUTING.md#docs) and [Guides](CONTRIBUTING.md#guides) say which document to read for the task at hand.

## Verify loop

1. Run `mise prep` once at the start of a session.
1. As you change a project, run `nx test <project>` and `nx typecheck <project>`.
1. Run `mise verify` often.
1. Run `CI=true mise verify` before you push to `main`. It runs on your machine, needs Podman, and runs everything CI would run.

[Common commands](CONTRIBUTING.md#common-commands) says what each command does.

## Finishing a change

> [!IMPORTANT]
>
> One developer is building this repository for now. When a story or changeset is dev-done, merge it to `main` and push, without a pull request, and say that you've merged and pushed. There's no GitHub CI run to wait for, as [Status](README.md#status) says.

## Keeping the docs current

Follow [Docs](CONTRIBUTING.md#docs), in CONTRIBUTING.md. List a new document there, rather than here.
