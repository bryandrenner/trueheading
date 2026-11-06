# Debt

Deferred decisions, caveats, and known gaps that aren't yet part of an epic. When one is planned, move it into the epic or story that addresses it, in [upcoming-epics.md](../upcoming-epics.md) or [upcoming-stories.md](../upcoming-stories.md), and remove it here.

## A .NET host that fails at startup never exits in a container

Found with the identity host's image tests, and reproduced with the API's image. A .NET host runs as PID 1 in its container. When it throws an unhandled exception, such as an `OptionsValidationException` for a missing setting, the runtime aborts with `SIGABRT`, which the kernel ignores for PID 1, so the process hangs, and the container keeps running.

- **Effect in `dev`:** an API task that fails at startup stays running, unhealthy, until its load balancer's health check gives up on it, rather than stopping at once, so a failed rollout takes longer to roll back, and its tasks' status doesn't say why.
- **Fix:** set `initProcessEnabled` in each host's task definition, under `linuxParameters`, so that an init process is PID 1, as `podman run --init` makes it, and test it in each host's image tests. The identity host's image tests already run with `--init`, and the live epic's identity host bullet requires it.

## Identity's passkeys aren't in the identity store

`IdentityStoreDbContext` derives from Identity's `IdentityUserContext` with two type arguments, which leaves out the passkey table that .NET 10's schema version 3 adds. Supporting passkeys means moving to the base class that takes a passkey type, and adding a migration. No epic plans passkeys yet.

## A DB migrator image test hides why its first run failed

`DbMigratorImageTests.SecondRun_AppliesNothing` ignores the exit code of the migrator's first run. Under the load of `CI=true just verify`, which runs every image's tests at once, that run has been seen to fail, and the test then reports only that `__EFMigrationsHistory` doesn't exist. It passed on rerunning, so the cause wasn't found.

- **Fix:** assert that the first run exits `0`, with its output in the message, as the second run's assertion does, so that the next failure says why.
