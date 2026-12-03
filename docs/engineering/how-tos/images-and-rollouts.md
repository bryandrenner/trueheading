# Images and rollouts

How to build, test, scan, push, and roll out a deployable's image by hand. The deploy workflow does this for each commit on `main`, as [Continuous integration](../../../CONTRIBUTING.md#continuous-integration) describes.

## Build, test, and scan a deployable's image

```sh
npx nx package public-website
npx nx image-test public-website
npx nx scan-image public-website

npx nx package api
npx nx image-test api
npx nx scan-image api

npx nx package db-migrator
npx nx image-test db-migrator
npx nx scan-image db-migrator

npx nx package web-client
npx nx image-test web-client
npx nx scan-image web-client

npx nx package identity
npx nx image-test identity
npx nx scan-image identity
```

These are performed as a part of `CI=true mise verify`, and need Podman running.

- `package` checks that the workstation is ready and that Podman is running, naming the fix if not, then builds the deployable, then its image, tagged with the full SHA of `HEAD`. Uncommitted changes are included, though the tag doesn't say so. The public website's image is built from its `Containerfile`. The API's, the DB migrator's, the web client's, and the identity host's are published by the .NET SDK, with `dotnet publish -t:PublishContainer`, straight to Podman, with no `Containerfile`. The web client's builds the SPA first, and holds its production build.
- `image-test` builds the image, runs it in a container, and tests it, such as that it runs as a non-root user. The public website's tests use Vitest, and the API's and the DB migrator's are in [apps/api-image-tests](../../../apps/api-image-tests) and [apps/db-migrator-image-tests](../../../apps/db-migrator-image-tests), which run them against PostgreSQL. The web client's are in [apps/web-client-image-tests](../../../apps/web-client-image-tests), and the identity host's in [apps/identity-image-tests](../../../apps/identity-image-tests), which run it with throwaway certificates. In VS Code, the **public-website: image tests**, **api: image tests**, **db-migrator: image tests**, **web-client: image tests**, and **identity: image tests** configurations build the image, then debug these tests.
- `scan-image` builds the image, then runs [OSV-Scanner](https://google.github.io/osv-scanner/) over the packages in it. It's defined once, in `targetDefaults` in [nx.json](../../../nx.json).

To run an image yourself, and browse to `http://localhost:8080`:

```sh
podman run --rm --publish 8080:8080 b2c-starter-public-website:$(git rev-parse HEAD)
podman run --rm --publish 8080:8080 --env OTEL_SERVICE_NAME=api --env ConnectionStrings__database='<connection string>' --env Oidc__Authority=https://auth.example.test --env Join__TermsUrl=https://example.test/terms --env Join__PrivacyPolicyUrl=https://example.test/privacy --env Join__HomepageUrl=https://example.test b2c-starter-api:$(git rev-parse HEAD)
```

The API, like every .NET host, refuses to start without `OTEL_SERVICE_NAME`, and without `ConnectionStrings__database`, `Oidc__Authority`, and the `Join__…` URLs, though `/alive` answers whether or not that database is reachable. Its image runs as Production, so it sends HSTS, and has no shell, so `podman exec` can't open one in it.

Each base image is pinned by tag and digest, the public website's in its [Containerfile](../../../apps/public-website/Containerfile), and the .NET hosts' in their project files, [the API's](../../../apps/api/B2cStarter.Api.csproj), [the migrator's](../../../apps/db-migrator/B2cStarter.DbMigrator.csproj), [the web client's](../../../apps/web-client/B2cStarter.WebClient.csproj), and [the identity host's](../../../apps/identity/B2cStarter.Identity.csproj), as `ContainerBaseImage`. To upgrade one, update both together. The public website's build also upgrades the base image's Alpine packages, so a fix that Alpine has published doesn't wait for nginx to republish its image. The API's base image is chiseled, with no package manager, so a fix in it waits for Microsoft to republish it.

The chiseled image has no ICU, so the DB migrator and the web client's BFF run in invariant globalization mode, set by `InvariantGlobalization` in their project files, locally too. If one needs culture data, such as to format a date for a locale, switch its base image to the `noble-chiseled-extra` variant, and remove `InvariantGlobalization`, as the identity host and the API do: the identity host compares emails after normalizing them to NFC, and the API normalizes what users type, such as display names, which does nothing in invariant mode, so each refuses to start without ICU.

## Push and roll out a deployable

```sh
npx nx push-image public-website --environment=dev
npx nx roll-out public-website --environment=dev
npx nx smoke-test public-website

npx nx push-image api --environment=dev
npx nx roll-out api --environment=dev

npx nx migrate-database db-migrator --environment=dev
```

The deploy workflow runs these, so you needn't, except to troubleshoot it. The first two need Podman running. They use the AWS profile in the environment's `workstation-config.yaml`, whatever `AWS_PROFILE` your shell has, and fail without one. In CI, they use the deploy role.

- `push-image` builds, tests, and scans the image, then pushes it to the deployable's registry, tagged with `HEAD`'s full SHA. It refuses to push uncommitted changes, or an image built for an architecture other than the services' `amd64`, such as on an Apple silicon Mac. If the tag is already pushed, it pushes nothing.
- `roll-out` pushes the image, then registers a revision of the deployable's task definition with only its image changed, points the deployable's service at it, and waits until the service is stable, which is once its new tasks pass their load balancer's health check. The API's checks `/health`, which covers the database. It fails if the rollout does, showing the service's latest events. If the service already runs that image, it changes nothing.
- `migrate-database` pushes the DB migrator's image, registers a revision of its task definition with only its image changed, runs it as a one-off task, in the private subnets, and waits until it stops. It fails unless the task exits with zero, naming where its output is. It stops a task that's still running after 15 minutes. Running it again for the same commit runs the task again, which applies nothing.
- `smoke-test` requests the homepage at `DEPLOYED_URL`, such as `DEPLOYED_URL=https://b2cstarter.drenner.tech npx nx smoke-test public-website`, and checks that it's served. In VS Code, the **public-website: smoke tests** configuration debugs it against `dev`. The API has no smoke test, since nothing outside the VPC can reach it, so its rollout's health check is its only check.

OpenTofu owns each task definition's shape, such as its CPU, memory, ports, and logging, in the deployable's `infra/` folder, such as [apps/public-website/infra](../../../apps/public-website/infra). A change to it reaches the service with the next rollout after that configuration is applied.
