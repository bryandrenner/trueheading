import { createFileRoute } from '@tanstack/react-router'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { TrashedBusinessItemPage } from '../business-items/trashed-business-item-page.tsx'

// By the item's ID, rather than its canonical ID, which an item outside the trash may
// have too.
export const Route = createFileRoute('/_signed-in/business-items/~/trash/$id')({
  loader: async ({ context: { queryClient, hasJoined }, params: { id } }) => {
    if (hasJoined) {
      await queryClient.query({
        ...businessItemQueries.byId(id),
        staleTime: itemLoaderStaleTime,
      })
    }
  },
  component: TrashedBusinessItemRoute,
})

function TrashedBusinessItemRoute() {
  const { id } = Route.useParams()

  // Keyed by it, so that another item's page starts afresh.
  return <TrashedBusinessItemPage key={id} id={id} />
}
