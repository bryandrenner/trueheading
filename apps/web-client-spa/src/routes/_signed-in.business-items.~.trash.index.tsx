import { createFileRoute } from '@tanstack/react-router'
import { BusinessItemTrashPage } from '../business-items/business-item-trash-page.tsx'

// Under `~`, which no canonical ID can be, since one starts with a letter or a digit, so
// that the page hides no item.
export const Route = createFileRoute('/_signed-in/business-items/~/trash/')({
  component: BusinessItemTrashPage,
})
