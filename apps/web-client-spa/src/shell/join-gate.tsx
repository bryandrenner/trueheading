import { useSuspenseQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { JoinPage } from '../account/join-page.tsx'
import { isJoinComplete, joinQuery } from '../account/join-query.ts'
import { WebClientShell } from './web-client-shell.tsx'

/**
 * Shows its children, which use the product, only once the signed-in user has joined,
 * and accepted the current terms and privacy policy, and the join step until then. Each
 * is in the app shell, which offers its navigation only once they've joined, but lets
 * them sign out at any step.
 */
export function JoinGate({ children }: { children: ReactNode }) {
  const { data: status } = useSuspenseQuery(joinQuery)

  return isJoinComplete(status) ? (
    <WebClientShell>{children}</WebClientShell>
  ) : (
    <WebClientShell joining>
      <JoinPage status={status} />
    </WebClientShell>
  )
}
