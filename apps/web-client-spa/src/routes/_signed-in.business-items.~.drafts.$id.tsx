import { createFileRoute, Outlet } from '@tanstack/react-router'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { DraftBusinessItemAtId } from '../business-items/draft-business-item-at-id.tsx'

// By the draft's ID, rather than its canonical ID, which a finished item may have too. The
// parent of each page under the draft's address, which loads the draft once for them.
export const Route = createFileRoute('/_signed-in/business-items/~/drafts/$id')(
  {
    loader: async ({ context: { queryClient, hasJoined }, params: { id } }) => {
      if (hasJoined) {
        await queryClient.query({
          ...businessItemQueries.byId(id),
          staleTime: itemLoaderStaleTime,
        })
      }
    },
    component: DraftBusinessItemAtIdRoute,
  },
)

function DraftBusinessItemAtIdRoute() {
  const { id } = Route.useParams()

  // Keyed by it, so that another draft's pages start afresh.
  return (
    <DraftBusinessItemAtId key={id} id={id}>
      <Outlet />
    </DraftBusinessItemAtId>
  )
}
