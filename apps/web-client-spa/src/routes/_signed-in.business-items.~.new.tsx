import { createFileRoute } from '@tanstack/react-router'
import { NewBusinessItemPage } from '../business-items/new-business-item-page.tsx'

// Under `~`, which no canonical ID can be, since one starts with a letter or a digit, so
// that the page hides no item.
export const Route = createFileRoute('/_signed-in/business-items/~/new')({
  component: NewBusinessItemPage,
})
