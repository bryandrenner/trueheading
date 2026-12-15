import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { SubitemDraftsPage } from '../subitems/subitem-drafts-page.tsx'

// Under `~`, which no canonical ID can be, so that the page hides no subitem.
export const Route = createFileRoute(
  '/_signed-in/business-items/~/drafts/$id/subitems/~/drafts/',
)({ component: SubitemDraftsRoute })

function SubitemDraftsRoute() {
  return <SubitemDraftsPage {...useBusinessItemAtAddress()} />
}
