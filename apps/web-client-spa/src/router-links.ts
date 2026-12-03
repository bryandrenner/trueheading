import { LinkButton } from '@bryandrenner/ui/components/button'
import { Link } from '@bryandrenner/ui/components/link'
import { createLink } from '@tanstack/react-router'

// `ui`'s links, wrapped with the router's, so that following one stays in the SPA, and
// its `to` is checked against the routes. A link to another page is a `RouterLink`,
// and a page's main action, even when it opens a page, is a `RouterLinkButton`.

export const RouterLink = createLink(Link)

export const RouterLinkButton = createLink(LinkButton)
