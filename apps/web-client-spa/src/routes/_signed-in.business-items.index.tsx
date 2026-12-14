import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { listSearchSchema } from '../business-items/business-item-list.ts'
import { BusinessItemsPage } from '../business-items/business-items-page.tsx'
import { rememberListSearch } from '../business-items/last-business-item-list-search.ts'

export const Route = createFileRoute('/_signed-in/business-items/')({
  validateSearch: listSearchSchema,
  component: BusinessItemsRoute,
})

function BusinessItemsRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  // So that each page below the list leads back to it as the user left it.
  useEffect(() => {
    rememberListSearch(search)
  }, [search])

  return (
    <BusinessItemsPage
      search={search}
      onSearchChange={(next) => {
        void navigate({ search: next, resetScroll: false })
      }}
    />
  )
}
