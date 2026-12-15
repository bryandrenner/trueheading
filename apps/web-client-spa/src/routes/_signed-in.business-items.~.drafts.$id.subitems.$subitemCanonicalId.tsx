import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { SubitemPage } from '../subitems/subitem-page.tsx'
import { loadSubitem } from '../subitems/subitem-queries.ts'

export const Route = createFileRoute(
  '/_signed-in/business-items/~/drafts/$id/subitems/$subitemCanonicalId',
)({
  loader: async ({
    context: { queryClient, hasJoined },
    params: { id, subitemCanonicalId },
  }) => {
    if (hasJoined) {
      // The item, as its parent route loads it, which this shares.
      const item = queryClient.query({
        ...businessItemQueries.byId(id),
        staleTime: itemLoaderStaleTime,
      })
      await loadSubitem(queryClient, item, subitemCanonicalId)
    }
  },
  component: SubitemRoute,
})

function SubitemRoute() {
  const { subitemCanonicalId } = Route.useParams()
  return (
    <SubitemPage
      {...useBusinessItemAtAddress()}
      canonicalId={subitemCanonicalId}
    />
  )
}
