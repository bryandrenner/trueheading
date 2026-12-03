import { createFileRoute } from '@tanstack/react-router'
import { TrashPage } from '../pages/trash-page.tsx'

// Before `/items/$canonicalId`, since a static segment wins, which is why `trash` can't be
// a canonical ID.
export const Route = createFileRoute('/_signed-in/items/trash')({
  component: TrashPage,
})
