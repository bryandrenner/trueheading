import { createFileRoute } from '@tanstack/react-router'
import {
  businessItemQueries,
  itemLoaderStaleTime,
} from '../business-items/business-item-queries.ts'
import { DraftBusinessItemPage } from '../business-items/draft-business-item-page.tsx'

// By the draft's ID, rather than its canonical ID, which a finished item may have too.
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
    component: DraftBusinessItemRoute,
  },
)

function DraftBusinessItemRoute() {
  const { id } = Route.useParams()

  // Keyed by it, so that another draft's page starts afresh.
  return <DraftBusinessItemPage key={id} id={id} />
}
