# Agent instructions

This file points to the repository's docs. They're written for every contributor, human or agent, so this file doesn't repeat them.

> [!IMPORTANT]
>
> This repository is currently a WIP being implemented by a solo developer. For any "dev-done" changeset / story, merge directly to `main` and push. No PR necessary. And reassure that you've merged to `main` and pushed. And don't worry about the CI run. Only consider services, checks, and tests that can run locally. Don't wait for the full CI check. It's excessive for now.

## Read first

- [README.md](README.md): what the product is, and its domain terms, such as user, team, membership, and staff.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, commands, and how to work in the repository.

## Read for the task at hand

| Document                                                                                       | Read it when you're                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/engineering/conventions.md](docs/engineering/conventions.md)                             | writing or reviewing code: projects, hosts, API operations, the database, SPAs, email, tests, or mise tasks                                                           |
| [docs/product/product-vision.md](docs/product/product-vision.md)                               | deciding what a feature should do, and for whom                                                                                                                       |
| [docs/engineering/engineering-principles.md](docs/engineering/engineering-principles.md)       | designing, implementing, or reviewing a change, or weighing a trade-off                                                                                               |
| [docs/engineering/technical-spec.md](docs/engineering/technical-spec.md)                       | choosing a tool or library, or following a decision at a one-way door, such as names, hostnames, identifiers, or errors                                               |
| [docs/upcoming-epics.md](docs/upcoming-epics.md)                                               | working out what's being built now and next, and why                                                                                                                  |
| [docs/upcoming-stories.md](docs/upcoming-stories.md)                                           | implementing a story. Its "Every story" section applies to each one.                                                                                                  |
| [docs/engineering/how-tos/local-development.md](docs/engineering/how-tos/local-development.md) | working on one deployable or library, running a host without the AppHost, sending email, changing the API's contract, or adding a database migration                  |
| [docs/engineering/how-tos/checks-and-tests.md](docs/engineering/how-tos/checks-and-tests.md)   | running one check or test suite on its own, checking a deployable's image, or handling a scanner's finding                                                            |
| [docs/engineering/how-tos/dependencies.md](docs/engineering/how-tos/dependencies.md)           | adding or upgrading a tool, package, or pinned image                                                                                                                  |
| [docs/engineering/how-tos/reskinning.md](docs/engineering/how-tos/reskinning.md)               | changing the GUIs' look, such as colours, fonts, the favicon, or icons                                                                                                |
| [docs/engineering/how-tos/cloud-sessions.md](docs/engineering/how-tos/cloud-sessions.md)       | changing how a Claude Code on the web session is set up                                                                                                               |
| [docs/engineering/how-tos/deploying.md](docs/engineering/how-tos/deploying.md)                 | working on deploy environments, secrets, the CI or deploy workflows, or publishing and rolling out by hand                                                            |
| [docs/engineering/how-tos/infrastructure.md](docs/engineering/how-tos/infrastructure.md)       | adding to, changing, checking, applying, or tearing down an environment's infrastructure, in `infra/`, other than the bootstrap, or in a deployable's `infra/` folder |
| [docs/engineering/how-tos/bootstrap.md](docs/engineering/how-tos/bootstrap.md)                 | changing `infra/bootstrap/`, or the deploy role's permissions, or preparing an environment's AWS account                                                              |

## Commands

[CONTRIBUTING.md](CONTRIBUTING.md#common-commands) says what each command does and when to run it.

- `mise prep`
- `mise verify`
- `CI=true mise verify`

## Keeping the docs current

Follow [Docs](CONTRIBUTING.md#docs), in CONTRIBUTING.md. Update this file only to point to a new document.
