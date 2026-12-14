import { createFileRoute } from '@tanstack/react-router'
import { SignedInLayout } from '../shell/signed-in-layout.tsx'

// Every route under it, in a file named `_signed-in.*`, needs sign-in.
export const Route = createFileRoute('/_signed-in')({
  component: SignedInLayout,
})
