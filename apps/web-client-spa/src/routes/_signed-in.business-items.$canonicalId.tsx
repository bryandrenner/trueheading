import { createFileRoute } from '@tanstack/react-router'
import { BusinessItemPage } from '../business-items/business-item-page.tsx'

export const Route = createFileRoute('/_signed-in/business-items/$canonicalId')(
  {
    component: BusinessItemRoute,
  },
)

function BusinessItemRoute() {
  const { canonicalId } = Route.useParams()

  // Keyed by it, so that another item's page starts afresh.
  return <BusinessItemPage key={canonicalId} canonicalId={canonicalId} />
}
