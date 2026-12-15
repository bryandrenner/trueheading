import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { NewSubitemPage } from '../subitems/new-subitem-page.tsx'

// Under `~`, which no canonical ID can be, so that the page hides no subitem.
export const Route = createFileRoute(
  '/_signed-in/business-items/~/drafts/$id/subitems/~/new',
)({ component: NewSubitemRoute })

function NewSubitemRoute() {
  return <NewSubitemPage {...useBusinessItemAtAddress()} />
}
