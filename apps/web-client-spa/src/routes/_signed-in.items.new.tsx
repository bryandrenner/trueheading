import { createFileRoute } from '@tanstack/react-router'
import { NewBusinessItemPage } from '../pages/new-business-item-page.tsx'

// Before `/items/$canonicalId`, since a static segment wins, which is why `new` can't be
// a canonical ID.
export const Route = createFileRoute('/_signed-in/items/new')({
  component: NewBusinessItemPage,
})
