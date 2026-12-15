import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { loadSubitemById } from '../subitems/subitem-queries.ts'
import { TrashedSubitemPage } from '../subitems/trashed-subitem-page.tsx'

// By the subitem's ID, rather than its canonical ID, which a subitem outside the trash may
// have too.
export const Route = createFileRoute(
  '/_signed-in/business-items/$canonicalId/subitems/~/trash/$subitemId',
)({
  loader: async ({
    context: { queryClient, hasJoined },
    params: { canonicalId, subitemId },
  }) => {
    if (hasJoined) {
      // The item, as its parent route loads it, which this shares.
      const item = queryClient.query({
        ...businessItemQueries.byCanonicalId(canonicalId),
        staleTime: itemLoaderStaleTime,
      })
      await loadSubitemById(queryClient, item, subitemId)
    }
  },
  component: TrashedSubitemRoute,
})

function TrashedSubitemRoute() {
  const { subitemId } = Route.useParams()
  return <TrashedSubitemPage {...useBusinessItemAtAddress()} id={subitemId} />
}
