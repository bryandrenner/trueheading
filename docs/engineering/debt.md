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

## A sign-in request holds a transaction while it sends the email

`EmailSignIn.RequestAsync` supersedes the address's earlier sign-ins, and adds the new one, in a transaction that it commits only once the SMTP server accepts the email, so that an email that wasn't sent changes nothing. Until then, which `Email__Timeout` bounds at 10 seconds by default, it holds a connection, and locks the address's earlier rows.

- **Effect:** under load, slow SMTP ties up the identity host's database connections. Each address's requests are rate-limited, so one address can't hold many.
- **Fix:** when the worker sends email through the outbox, with [events, audit, and background work](../upcoming-epics.md#events-audit-and-background-work), write the email to the outbox in the same transaction, and commit at once.

## Sign-in limits are approximate

The per-address limit counts the address's emails, then adds one, without a lock, so requests at once can each pass it, and each leave a pending sign-in working, rather than the newer superseding the older. The per-IP limit is counted by each instance of the identity host on its own.

- **Effect:** a burst of simultaneous requests can send an address a few more emails than its limit, each with a working code. Five wrong codes a sign-in still bound guessing.
- **Fix, if it matters:** take a PostgreSQL advisory lock on the normalized address for the request's transaction, and back the per-IP limiter with Valkey, as the [technical spec](technical-spec.md#back-end) foresees.

## The web client's data protection keys aren't shared

The web client's BFF keeps each session's tokens in a cookie that data protection encrypts, with keys that stay where ASP.NET Core keeps them by default: in the user's profile, on the machine the process runs on, which no other instance shares, and which a new container doesn't keep.

- **Effect:** once deployed, a restart or a new instance of the BFF can't read the sessions that another issued, so everyone signed in is signed out. Under `just start`, sessions survive restarts.
- **Fix:** when the live epic deploys the web client, persist its keys where every instance shares them, as the identity host does in its database, and protect them at rest.
