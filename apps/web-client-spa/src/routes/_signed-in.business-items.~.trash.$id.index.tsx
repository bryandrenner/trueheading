import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { TrashedBusinessItemPage } from '../business-items/trashed-business-item-page.tsx'

export const Route = createFileRoute('/_signed-in/business-items/~/trash/$id/')(
  { component: TrashedBusinessItemRoute },
)

function TrashedBusinessItemRoute() {
  return <TrashedBusinessItemPage {...useBusinessItemAtAddress()} />
}
