import { Button } from '@bryandrenner/ui/components/button'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { isJoinComplete, joinQuery } from './join-query.ts'
import { JoinPage } from './pages/join-page.tsx'
import { WebClientShell } from './web-client-shell.tsx'

/**
 * Shows its children, which use the product, only once the signed-in user has joined,
 * and accepted the current terms and privacy policy, and the join step until then. Each
 * is in the app shell, which offers its navigation only once they've joined, but lets
 * them sign out at any step.
 */
export function JoinGate({ children }: { children: ReactNode }) {
  const intl = useIntl()
  const status = useQuery(joinQuery)

  if (status.data !== undefined) {
    return isJoinComplete(status.data) ? (
      <WebClientShell>{children}</WebClientShell>
    ) : (
      <WebClientShell joining>
        <JoinPage status={status.data} />
      </WebClientShell>
    )
  }

  return (
    <WebClientShell joining>
      <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
        {status.isError ? (
          <>
            <p role="alert">
              {intl.formatMessage({
                id: 'join.statusFailed',
                defaultMessage:
                  "We couldn't load your account. Please try again in a moment.",
              })}
            </p>
            <Button
              onPress={() => {
                void status.refetch()
              }}
            >
              {intl.formatMessage({
                id: 'join.retry',
                defaultMessage: 'Try again',
              })}
            </Button>
          </>
        ) : (
          <p role="status">
            {intl.formatMessage({
              id: 'join.loading',
              defaultMessage: 'Loading…',
            })}
          </p>
        )}
      </main>
    </WebClientShell>
  )
}
