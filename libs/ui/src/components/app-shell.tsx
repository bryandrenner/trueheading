import { cn } from 'cn'
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useContext,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  Link as LinkPrimitive,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components'
import { IconButton } from './icon-button.tsx'
import { NavigationIcon } from './icons.tsx'
import { SheetContent, SheetHeader, SheetTitle } from './sheet.tsx'
import { Tooltip, TooltipTrigger } from './tooltip.tsx'

// The frame around a GUI's signed-in pages: a header with the product's name, a toggle
// for the navigation, and the user's menu, the navigation beside the page, and a footer
// below the page, which sits at the bottom of the window when the page is short. On a wide
// screen, the navigation is a sidebar that the toggle collapses to a rail of icons,
// each named by a tooltip, and expands again, and that stays as the user left it. On a
// narrow one, the toggle opens it in a sheet, from the start edge, which closes once
// the user follows a link in it.
//
// It knows nothing of the GUI's router. A GUI passes its links already made, from
// `AppNavLink` and `BrandLink` through its router's own link factory, such as TanStack
// Router's `createLink`, so that each link's route is checked against the GUI's routes,
// and marked as the current page by the router.

/** What the shell says, in the user's language, since `ui` has no messages of its own. */
export interface AppShellLabels {
  /** The skip link's text, such as "Skip to content". */
  skipToContent: string
  /** Names the navigation landmark, such as "Main", which a screen reader follows with "navigation". */
  navigation: string
  /** The toggle's name on a narrow screen, where it opens the sheet, such as "Show navigation". */
  showNavigation: string
  /** The toggle's name on a wide screen, while the sidebar is expanded, such as "Collapse navigation". */
  collapseNavigation: string
  /** The toggle's name on a wide screen, while the sidebar is a rail, such as "Expand navigation". */
  expandNavigation: string
  /** The sheet's close button's name, such as "Close navigation". */
  closeNavigation: string
}

/**
 * @param brand The product's name, as a `BrandLink` to its home page, at the start of
 * the header, and atop the sheet.
 * @param nav The navigation's links, as an `AppNav` of `AppNavLink`s. Without it, the
 * shell has no navigation, and no toggle, such as before the user may use the product.
 * @param userMenu Who's signed in, and what they can do about their account, at the
 * end of the header.
 * @param footer What ends every page, such as the copyright and links to the product's
 * legal documents, in the shell's `<footer>`, whose items wrap.
 * @param children The page, with its own `<main>`.
 */
function AppShell({
  brand,
  nav,
  userMenu,
  footer,
  labels,
  children,
}: {
  brand: ReactNode
  nav?: ReactNode
  userMenu: ReactNode
  footer?: ReactNode
  labels: AppShellLabels
  children: ReactNode
}) {
  const wide = useSyncExternalStore(subscribeToWidth, isWide)
  const [collapsed, setCollapsed] = useState(readNavigationCollapsed)
  const [sheetOpen, setSheetOpen] = useState(false)

  return (
    <div
      data-slot="app-shell"
      className="flex min-h-svh flex-col bg-background text-foreground"
    >
      <a
        href={`#${CONTENT_ID}`}
        onClick={skipToContent}
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-3 focus:ring-ring/50 focus:outline-none"
      >
        {labels.skipToContent}
      </a>
      <header
        data-slot="app-shell-header"
        className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-2 sm:px-3"
      >
        {nav === undefined ? null : (
          <IconButton
            aria-label={
              wide
                ? collapsed
                  ? labels.expandNavigation
                  : labels.collapseNavigation
                : labels.showNavigation
            }
            aria-expanded={wide ? !collapsed : sheetOpen}
            onPress={() => {
              if (wide) {
                setCollapsed(!collapsed)
                writeNavigationCollapsed(!collapsed)
              } else {
                setSheetOpen(true)
              }
            }}
          >
            <NavigationIcon />
          </IconButton>
        )}
        <div className="min-w-0 truncate px-1">{brand}</div>
        <div className="ml-auto flex min-w-0 items-center">{userMenu}</div>
      </header>
      <div className="flex min-h-0 flex-1">
        {nav !== undefined && wide ? (
          <nav
            aria-label={labels.navigation}
            data-slot="app-shell-sidebar"
            className={cn(
              'sticky top-14 h-[calc(100svh-3.5rem)] shrink-0 overflow-y-auto border-r border-sidebar-border bg-sidebar text-sidebar-foreground',
              collapsed ? 'w-14' : 'w-60',
            )}
          >
            <AppNavContext value={{ collapsed }}>{nav}</AppNavContext>
          </nav>
        ) : null}
        <div
          id={CONTENT_ID}
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col outline-none"
        >
          {/* Grows, so that the footer sits at the bottom of a short page's window, and
              keeps the page's own layout, such as a centred `<main>`, as a block. */}
          <div className="flex-1">{children}</div>
          {footer === undefined ? null : (
            <footer
              data-slot="app-shell-footer"
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border px-6 py-4 text-sm text-muted-foreground"
            >
              {footer}
            </footer>
          )}
        </div>
      </div>
      {nav === undefined ? null : (
        <SheetContent
          side="left"
          isOpen={!wide && sheetOpen}
          onOpenChange={setSheetOpen}
          closeLabel={labels.closeNavigation}
          className="w-72 gap-0 bg-sidebar text-sidebar-foreground"
        >
          {/* Closes the sheet once the user follows any link in it. */}
          <div
            className="contents"
            onClickCapture={(event: MouseEvent) => {
              if (
                event.target instanceof Element &&
                event.target.closest('a') !== null
              ) {
                setSheetOpen(false)
              }
            }}
          >
            <SheetHeader className="h-14 justify-center border-b border-sidebar-border py-0 pr-14">
              <SheetTitle className="truncate">{brand}</SheetTitle>
            </SheetHeader>
            <nav aria-label={labels.navigation}>{nav}</nav>
          </div>
        </SheetContent>
      )}
    </div>
  )
}

/** The navigation's list of links. */
function AppNav({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <ul
      data-slot="app-nav"
      className={cn('flex flex-col gap-1 p-2', className)}
    >
      {children}
    </ul>
  )
}

/**
 * A link in the navigation. It's marked as the current page by `aria-current="page"`,
 * which a router's link sets, as TanStack Router's does.
 *
 * @param icon Its icon, from `icons.tsx`, before its label, or alone in the rail.
 * @param label Its name. In the rail, it's hidden from sight, but still names the link
 * for assistive technology, and shows in a tooltip.
 */
function AppNavLink({
  icon,
  label,
  className,
  ...props
}: Omit<LinkPrimitiveProps, 'className' | 'children'> & {
  icon: ReactNode
  label: string
  className?: string
}) {
  const { collapsed } = useContext(AppNavContext)

  return (
    <li className="flex">
      <TooltipTrigger isDisabled={!collapsed}>
        <LinkPrimitive
          data-slot="app-nav-link"
          className={cn(
            "flex h-9 flex-1 items-center gap-2 rounded-md text-sm font-medium text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-focus-visible:ring-3 data-focus-visible:ring-ring/50 aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
            collapsed ? 'justify-center' : 'px-3',
            className,
          )}
          {...props}
        >
          {icon}
          <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
        </LinkPrimitive>
        <Tooltip placement="end">{label}</Tooltip>
      </TooltipTrigger>
    </li>
  )
}

/** The product's name, as a link to its home page. */
function BrandLink({
  className,
  ...props
}: Omit<LinkPrimitiveProps, 'className'> & { className?: string }) {
  return (
    <LinkPrimitive
      data-slot="brand-link"
      className={cn(
        'rounded-md text-base font-semibold text-foreground outline-none data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    />
  )
}

export { AppNav, AppNavLink, AppShell, BrandLink }

const CONTENT_ID = 'app-shell-content'

// Whether the navigation that a link is in is the rail. The sheet's never is.
const AppNavContext = createContext({ collapsed: false })

// Tailwind's `md` breakpoint, from which the navigation is a sidebar rather than a sheet.
const WIDE_QUERY = '(min-width: 48rem)'

// So that the user's choice of a collapsed sidebar lasts beyond the page. Its name
// changed when the sidebar stopped hiding, so a browser that had hidden it sees it
// expanded once.
const NAVIGATION_COLLAPSED_KEY = 'appShell.navigationCollapsed'

function subscribeToWidth(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener('change', onChange)
  return () => {
    query.removeEventListener('change', onChange)
  }
}

function isWide() {
  return window.matchMedia(WIDE_QUERY).matches
}

// Moves the focus to the page, past the header and the navigation, as a skip link
// does, without changing the URL's fragment, which a router might take as navigation.
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  event.preventDefault()
  document.getElementById(CONTENT_ID)?.focus()
}

// A browser can refuse storage, such as for a site whose data the user blocks. The
// choice then lasts only as long as the page.
function readNavigationCollapsed() {
  try {
    return window.localStorage.getItem(NAVIGATION_COLLAPSED_KEY) === 'true'
  } catch {
    return false
  }
}

function writeNavigationCollapsed(collapsed: boolean) {
  try {
    if (collapsed) {
      window.localStorage.setItem(NAVIGATION_COLLAPSED_KEY, 'true')
    } else {
      window.localStorage.removeItem(NAVIGATION_COLLAPSED_KEY)
    }
  } catch {
    // As `readNavigationCollapsed` says.
  }
}
