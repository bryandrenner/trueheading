import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { SubitemTrashPage } from '../subitems/subitem-trash-page.tsx'

// Under `~`, which no canonical ID can be, so that the page hides no subitem.
export const Route = createFileRoute(
  '/_signed-in/business-items/$canonicalId/subitems/~/trash/',
)({ component: SubitemTrashRoute })

function SubitemTrashRoute() {
  return <SubitemTrashPage {...useBusinessItemAtAddress()} />
}
