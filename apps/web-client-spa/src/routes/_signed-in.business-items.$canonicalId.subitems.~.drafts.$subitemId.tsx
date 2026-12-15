import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { DraftSubitemPage } from '../subitems/subitem-page.tsx'
import { loadSubitemById } from '../subitems/subitem-queries.ts'

// By the draft's ID, rather than its canonical ID, which a finished subitem may have too.
export const Route = createFileRoute(
  '/_signed-in/business-items/$canonicalId/subitems/~/drafts/$subitemId',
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
  component: DraftSubitemRoute,
})

function DraftSubitemRoute() {
  const { subitemId } = Route.useParams()
  return <DraftSubitemPage {...useBusinessItemAtAddress()} id={subitemId} />
}
