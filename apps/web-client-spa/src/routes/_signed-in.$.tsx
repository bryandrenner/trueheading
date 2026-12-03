import { createFileRoute } from '@tanstack/react-router'
import { NotFoundPage } from '../pages/not-found-page.tsx'

// Every path that no other route has, such as `/items`, which the business items pages
// left. Under `_signed-in`, rather than the router's `defaultNotFoundComponent`, so that
// a signed-out visitor goes to sign in first, and a user sees it in the app shell.
export const Route = createFileRoute('/_signed-in/$')({
  component: NotFoundPage,
})
