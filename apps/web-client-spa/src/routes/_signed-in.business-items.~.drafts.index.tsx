import { createFileRoute } from '@tanstack/react-router'
import { BusinessItemDraftsPage } from '../business-items/business-item-drafts-page.tsx'

// Under `~`, which no canonical ID can be, since one starts with a letter or a digit, so
// that the page hides no item.
export const Route = createFileRoute('/_signed-in/business-items/~/drafts/')({
  component: BusinessItemDraftsPage,
})
