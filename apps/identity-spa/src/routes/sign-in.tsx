import { createFileRoute } from '@tanstack/react-router'
import { SignInPage } from '../pages/sign-in-page.tsx'

// Where the identity host sends a signed-out visitor, with the request to return to,
// through `IdentityStoreExtensions.SignInPath`.
export const Route = createFileRoute('/sign-in')({ component: SignInPage })
