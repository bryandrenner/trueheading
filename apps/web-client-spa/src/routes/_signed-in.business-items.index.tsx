import { createFileRoute } from '@tanstack/react-router'
import { parseListSearch } from '../business-item-list.ts'
import { BusinessItemsPage } from '../pages/business-items-page.tsx'

export const Route = createFileRoute('/_signed-in/business-items/')({
  validateSearch: parseListSearch,
  component: BusinessItemsRoute,
})

function BusinessItemsRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <BusinessItemsPage
      search={search}
      onSearchChange={(next) => {
        void navigate({ search: next, resetScroll: false })
      }}
    />
  )
}
