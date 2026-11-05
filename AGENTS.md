# Agent instructions

This file points to the repository's docs. They're written for every contributor, human or agent, so this file doesn't repeat them.

## Read first

- [README.md](README.md): what the product is, and its domain terms, such as user, team, membership, and staff.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, commands, and how to work in the repository.

## Read for the task at hand

| Document                                                                                             | Read it when you're                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/product/product-vision.md](docs/product/product-vision.md)                                     | deciding what a feature should do, and for whom                                                                                                             |
| [docs/engineering/engineering-principles.md](docs/engineering/engineering-principles.md)             | designing, implementing, or reviewing a change, or weighing a trade-off                                                                                     |
| [docs/engineering/technical-spec.md](docs/engineering/technical-spec.md)                             | choosing a tool or library, or following a convention, such as names, hostnames, identifiers, or errors                                                     |
| [docs/upcoming-epics.md](docs/upcoming-epics.md)                                                     | working out what's being built now and next, and why                                                                                                        |
| [docs/upcoming-stories.md](docs/upcoming-stories.md)                                                 | implementing a story. Its "Every story" section applies to each one.                                                                                        |
| [docs/engineering/how-tos/bootstrap.md](docs/engineering/how-tos/bootstrap.md)                       | changing `infra/bootstrap/`, or the deploy role's permissions, or preparing an environment's AWS account                                                    |
| [docs/engineering/command-cheatsheet.md](docs/engineering/command-cheatsheet.md)                     | doing a quick lookup of a CLI command                                                                                                                       |
| [docs/engineering/how-tos/infrastructure.md](docs/engineering/how-tos/infrastructure.md)             | adding to, changing, applying, or tearing down an environment's infrastructure, in `infra/`, other than the bootstrap, or in a deployable's `infra/` folder |
| [docs/engineering/proposals/account-split-plan.md](docs/engineering/proposals/account-split-plan.md) | adding anything to `dev` while it's in the management account, or moving it into its own account                                                            |
| [docs/engineering/proposals/lite-infra.md](docs/engineering/proposals/lite-infra.md)                 | working on the lite infrastructure strategy, or changing how an environment chooses its infrastructure                                                      |

## Commands

[CONTRIBUTING.md](CONTRIBUTING.md#common-tasks) says what each command does and when to run it.

- `npm install`
- `just verify`
- `CI=true just verify`

## Keeping the docs current

- When a change affects setup, commands, or how to work in the repository, update `CONTRIBUTING.md`, not this file. Update this file only to point to a new document.
- When a change alters a decision recorded in the technical spec, update the spec.
