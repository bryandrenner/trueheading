import { createFileRoute, Outlet } from '@tanstack/react-router'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { TrashedBusinessItemAtId } from '../business-items/trashed-business-item-at-id.tsx'

// By the item's ID, rather than its canonical ID, which an item outside the trash may
// have too. The parent of each page under the trashed item's address, which loads the
// item once for them.
export const Route = createFileRoute('/_signed-in/business-items/~/trash/$id')({
  loader: async ({ context: { queryClient, hasJoined }, params: { id } }) => {
    if (hasJoined) {
      await queryClient.query({
        ...businessItemQueries.byId(id),
        staleTime: itemLoaderStaleTime,
      })
    }
  },
  component: TrashedBusinessItemAtIdRoute,
})

function TrashedBusinessItemAtIdRoute() {
  const { id } = Route.useParams()

  // Keyed by it, so that another item's pages start afresh.
  return (
    <TrashedBusinessItemAtId key={id} id={id}>
      <Outlet />
    </TrashedBusinessItemAtId>
  )
}
