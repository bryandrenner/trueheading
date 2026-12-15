import { createFileRoute, Outlet } from '@tanstack/react-router'
import { BusinessItemAtCanonicalId } from '../business-items/business-item-at-canonical-id.tsx'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'

// The parent of each page under the item's address, which loads the item once for them.
export const Route = createFileRoute('/_signed-in/business-items/$canonicalId')(
  {
    loader: async ({
      context: { queryClient, hasJoined },
      params: { canonicalId },
    }) => {
      if (hasJoined) {
        await queryClient.query({
          ...businessItemQueries.byCanonicalId(canonicalId),
          staleTime: itemLoaderStaleTime,
        })
      }
    },
    component: BusinessItemAtCanonicalIdRoute,
  },
)

function BusinessItemAtCanonicalIdRoute() {
  const { canonicalId } = Route.useParams()

  // Keyed by it, so that another item's pages start afresh.
  return (
    <BusinessItemAtCanonicalId key={canonicalId} canonicalId={canonicalId}>
      <Outlet />
    </BusinessItemAtCanonicalId>
  )
}
