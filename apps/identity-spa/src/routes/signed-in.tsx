import { createFileRoute } from '@tanstack/react-router'
import { SignedInPage } from '../pages/signed-in-page.tsx'

// Where `IdentityUiPaths.SignedIn` sends a browser that's signed in, when no
// client asked for the sign-in.
export const Route = createFileRoute('/signed-in')({ component: SignedInPage })
