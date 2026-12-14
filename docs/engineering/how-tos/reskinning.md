# Reskinning the GUIs

How to change the look of the web client, the identity SPA, and the public website together, such as for a rebrand. All three take their look from the `ui` library, so a reskin changes a few files there, rather than the apps or the components.

## What a skin is

The components are [shadcn/ui](https://ui.shadcn.com/docs/theming)'s, which style themselves only with design tokens, such as `bg-primary` or `rounded-md`, never with a colour of their own. So the skin is the tokens' values:

| File | Holds | Change it when |
| --- | --- | --- |
| [libs/ui/src/styles/theme.css](../../../libs/ui/src/styles/theme.css) | The skin: each token's value, in light (`:root`) and dark (`.dark`) | Reskinning |
| [libs/ui/src/styles/globals.css](../../../libs/ui/src/styles/globals.css) | The contract: which tokens exist, and the Tailwind utilities that use them | A component needs a token that isn't there yet |
| [libs/ui/src/components/icons.tsx](../../../libs/ui/src/components/icons.tsx) | The icons, named for what they mean, such as `DeleteIcon`, from [Lucide](https://lucide.dev/) | Changing an icon, or the icon library |
| [libs/ui/public/](../../../libs/ui/public) | Files that every GUI serves unbundled at its root: [favicon.svg](../../../libs/ui/public/favicon.svg), and [color-scheme.js](../../../libs/ui/public/color-scheme.js), which puts the `dark` class on the page when the user has chosen dark, or, without a choice of their own, while the OS prefers it | Reskinning, for the favicon, or changing how the colour scheme is chosen |

## Replace the skin

1. Make a theme with a generator that exports shadcn/ui's tokens, such as [shadcn/ui's themes](https://ui.shadcn.com/themes) or [tweakcn](https://tweakcn.com/).
2. Replace the `:root` and `.dark` blocks in `theme.css` with the exported ones. Keep the comments that say why a value was chosen for contrast, and check those values again.
3. Keep `--font-sans` in `:root`, since `globals.css` gives `font-sans` no fallback of its own. To change the typeface, add its [Fontsource](https://fontsource.org/) package to `ui`, and replace the `@import` at the top of `theme.css` and the family's name in `--font-sans`. Fontsource serves the font files from the app's own origin, as the pages' Content Security Policy requires.
4. Replace `favicon.svg`. A favicon can't read the page's tokens, so its colours are hex copies of them, in light and in dark.
5. An export may set tokens that `globals.css` doesn't map, such as `--card` or `--chart-1`. They're harmless. Map one in `@theme inline` only when a component uses it. Keep the ones that `globals.css` maps, such as `--popover` and `--accent`, which menus and sheets use, and the `--sidebar` ones, which the app shell's navigation uses. An export without them leaves those parts unstyled.
6. Run `CI=true mise verify`, whose Storybook tests check every component's colour contrast, in light and in dark, and whose end-to-end tests check a page of each GUI in dark.

## Rename the product

The name has a form that users see, and forms that only contributors and operators do. Change the display name whenever you like. Change the identifiers before anything is deployed, since some can't change afterwards without moving data.

### The display name

Change "B2C Starter" in:

- [the web client's product.ts](../../../apps/web-client-spa/src/product.ts), which also names the copyright's holder
- [the identity SPA's product.ts](../../../apps/identity-spa/src/product.ts), and the title in its [index.html](../../../apps/identity-spa/index.html)
- the public website's [page.astro](../../../apps/public-website/src/layouts/page.astro), and its [homepage](../../../apps/public-website/src/pages/index.astro), [terms](../../../apps/public-website/src/pages/terms.astro), and [privacy policy](../../../apps/public-website/src/pages/privacy.astro)
- the identity host's emails: [SignInEmail.resx](../../../apps/identity/SignIn/SignInEmail.resx), [EmailChangeEmail.resx](../../../apps/identity/ChangeEmail/EmailChangeEmail.resx), and [EmailChangedNotice.resx](../../../apps/identity/ChangeEmail/EmailChangedNotice.resx)
- the emails' sender, `Email__SenderName`, in [the AppHost](../../../apps/app-host/AppHost.cs), and in the identity host's [launch profile](../../../apps/identity/Properties/launchSettings.json)
- the OpenAPI documents' titles, in [ApiDocuments.cs](../../../apps/api/ApiDocuments.cs). Build the API to regenerate [the documents](../../../apps/api/openapi), and commit them.

Then search for what's left, which is tests, a story, and docs:

```sh
git grep -n 'B2C Starter'
```

### The identifiers

Each form is used where its platform's naming rules call for it. "One-way" means that once an environment has it, changing it means recreating what it names, and moving the data.

| Form | Names | Find it with | Once deployed |
| --- | --- | --- | --- |
| `B2cStarter` | .NET namespaces, and project and solution files | `git grep -n B2cStarter` and `git ls-files '*B2cStarter*'` | Free. It reaches only telemetry, such as the logs' categories. |
| `b2c_starter` | The databases, and the PostgreSQL roles that the hosts connect as | `git grep -n b2c_starter` | One-way. A renamed database is a new, empty one. |
| `b2c-starter` | Image repositories, cloud resources, and their `Project` tag, the OpenTofu state's bucket, the deploy role, the GitHub repository, and the local PostgreSQL volume | `git grep -n b2c-starter` | One-way. OpenTofu creates most renamed resources anew, and deletes the old ones. |
| `b2cstarter` | Each environment's base domain, `baseDomain` in its `live-config.yaml` | `git grep -n 'b2cstarter\.' -- ':!*.lock.json'` | One-way. [Hostnames](../technical-spec.md#hostnames) says what holds it. |

- **The npm packages** are named under `@workspace/`, a scope that names no product, so leave it.
- **The .NET namespace:** rename the files with `git mv`, then run `dotnet restore B2cStarter.slnx`, by its new name, to rewrite each `packages.lock.json`. Each migration names the namespace, so `check-migrations` fails, and says that migrations changed, until the rename is on `main`. Expect that, and check that nothing else in the migrations changed. Give the rename a commit of its own.
- **The local volume:** a renamed one starts empty, and `mise start` migrates and seeds it. Run `mise drop-db` before the rename, or the old volume stays.
- **The GitHub repository:** `github_subject_prefix`, in [infra/bootstrap/dev.tfvars](../../../infra/bootstrap/dev.tfvars), names it, with its owner, and decides which repository may deploy.

## The app shell

The web client's signed-in pages are framed by `ui`'s [app-shell.tsx](../../../libs/ui/src/components/app-shell.tsx): a header with the product's name and the user's menu, the navigation, and a footer. A skin restyles it through the tokens, like any component. Its layout, such as the sidebar's width, is in its own classes. What it holds is the web client's, in [web-client-shell.tsx](../../../apps/web-client-spa/src/shell/web-client-shell.tsx).

## What a skin can't change

A skin changes colours, radii, and the like. The components' shape and density, such as a button's padding or height, are in their own Tailwind classes, from the registry's `aria-vega` style in [components.json](../../../libs/ui/components.json). To change those, add the components again from the registry in another style, and carry over the repository's own changes to them.

A skin reaches every page only while pages use the tokens' utilities, and `ui`'s components and icons. A page that uses a colour of Tailwind's own palette, such as `text-green-700`, keeps that colour through a reskin.

Components added from the registry later import Lucide's icons themselves, as [components.json](../../../libs/ui/components.json)'s `iconLibrary` says, so changing the icon library also means changing those, or adding them again with the new library.
