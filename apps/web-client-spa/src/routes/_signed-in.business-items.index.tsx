import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'
import { listSearchSchema } from '../business-item-list.ts'
import { rememberListSearch } from '../last-business-item-list-search.ts'
import { BusinessItemsPage } from '../pages/business-items-page.tsx'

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
