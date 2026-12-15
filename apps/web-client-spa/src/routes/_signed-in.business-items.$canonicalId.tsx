import { createFileRoute } from '@tanstack/react-router'
import { BusinessItemPage } from '../business-items/business-item-page.tsx'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'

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
    component: BusinessItemRoute,
  },
)

function BusinessItemRoute() {
  const { canonicalId } = Route.useParams()

  // Keyed by it, so that another item's page starts afresh.
  return <BusinessItemPage key={canonicalId} canonicalId={canonicalId} />
}
