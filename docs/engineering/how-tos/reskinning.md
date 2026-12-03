# Reskinning the GUIs

How to change the look of the web client, the identity SPA, and the public website together, such as for a rebrand. All three take their look from the `ui` library, so a reskin is a change to a few files there, not to the apps or the components.

## What a skin is

The components are [shadcn/ui](https://ui.shadcn.com/docs/theming)'s, which style themselves only with design tokens, such as `bg-primary` or `rounded-md`, never with a colour of their own. So the skin is the tokens' values:

| File                                                                          | Holds                                                                                                                                                                                                                                                                                                    | Change it when                                                           |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [libs/ui/src/styles/theme.css](../../../libs/ui/src/styles/theme.css)         | The skin: each token's value, in light (`:root`) and dark (`.dark`)                                                                                                                                                                                                                                      | Reskinning                                                               |
| [libs/ui/src/styles/globals.css](../../../libs/ui/src/styles/globals.css)     | The contract: which tokens exist, and the Tailwind utilities that use them                                                                                                                                                                                                                               | A component needs a token that isn't there yet                           |
| [libs/ui/src/components/icons.tsx](../../../libs/ui/src/components/icons.tsx) | The icons, named for what they mean, such as `DeleteIcon`, from [Lucide](https://lucide.dev/)                                                                                                                                                                                                            | Changing an icon, or the icon library                                    |
| [libs/ui/public/](../../../libs/ui/public)                                    | Files that every GUI serves unbundled at its root: [favicon.svg](../../../libs/ui/public/favicon.svg), and [color-scheme.js](../../../libs/ui/public/color-scheme.js), which puts the `dark` class on the page when the user has chosen dark, or, without a choice of their own, while the OS prefers it | Reskinning, for the favicon, or changing how the colour scheme is chosen |

## Replace the skin

1. Make a theme with a generator that exports shadcn/ui's tokens, such as [shadcn/ui's themes](https://ui.shadcn.com/themes) or [tweakcn](https://tweakcn.com/).
2. Replace the `:root` and `.dark` blocks in `theme.css` with the exported ones. Keep the comments that say why a value was chosen for contrast, and check those values again.
3. Keep `--font-sans` in `:root`, since `globals.css` gives `font-sans` no fallback of its own. To change the typeface, add its [Fontsource](https://fontsource.org/) package to `ui`, and replace the `@import` at the top of `theme.css` and the family's name in `--font-sans`. Fontsource serves the font files from the app's own origin, as the pages' Content Security Policy requires.
4. Replace `favicon.svg`. A favicon can't read the page's tokens, so its colours are hex copies of them, in light and in dark.
5. An export may set tokens that `globals.css` doesn't map, such as `--card` or `--chart-1`. They're harmless. Map one in `@theme inline` only when a component uses it. Keep the ones that `globals.css` maps, such as `--popover` and `--accent`, which menus and sheets use, and the `--sidebar` ones, which the app shell's navigation uses. An export without them leaves those parts unstyled.
6. Run `CI=true mise verify`, whose Storybook tests check every component's colour contrast, in light and in dark, and whose end-to-end tests check a page of each GUI in dark.

## Rename the product

The web client takes the product's name from [product.ts](../../../apps/web-client-spa/src/product.ts): its header, its page title, its landing page, its join step, and its footer's link to the homepage. `product.ts` also names the copyright's holder, after "©" in the footer, so change it with the name. The other places still name it themselves:

- the identity SPA's sign-in page, in [apps/identity-spa/src/](../../../apps/identity-spa/src);
- the public website, in [page.astro](../../../apps/public-website/src/layouts/page.astro)'s `productName`;
- the sign-in email's sender, in the `Email__SenderName` setting.

## The app shell

The web client's signed-in pages are framed by [app-shell.tsx](../../../libs/ui/src/components/app-shell.tsx): a header with the product's name and the user's menu, and the navigation, as a sidebar on a wide screen, which the user can collapse to a rail of icons, each named by a tooltip, or a sheet on a narrow one, and a footer below each page, which sits at the bottom of the window when the page is short. It's `ui`'s, so a skin restyles it through the tokens like any component. Its layout, such as the sidebar's and the rail's widths, is in its own classes, like a component's shape. What it holds is the web client's, in [web-client-shell.tsx](../../../apps/web-client-spa/src/web-client-shell.tsx).

## What a skin can't change

A skin changes colours, radii, and the like. The components' shape and density, such as a button's padding or height, are in their own Tailwind classes, from the registry's `aria-vega` style in [components.json](../../../libs/ui/components.json). To change those, add the components again from the registry in another style, and carry over the repository's own changes to them.

A skin reaches every page only while pages use the tokens' utilities, and `ui`'s components and icons. A page that uses a colour of Tailwind's own palette, such as `text-green-700`, keeps that colour through a reskin.

Components added from the registry later import Lucide's icons themselves, as [components.json](../../../libs/ui/components.json)'s `iconLibrary` says, so changing the icon library also means changing those, or adding them again with the new library.
