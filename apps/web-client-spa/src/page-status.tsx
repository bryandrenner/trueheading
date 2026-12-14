import { Button } from '@workspace/ui/components/button'
import { Page } from '@workspace/ui/components/page'
import { useQueryErrorResetBoundary } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useIntl } from 'react-intl'

/** Stands in for a page while its route loads what it's nothing without. */
export function PageLoading() {
  const intl = useIntl()
  return (
    <Page>
      <p role="status">
        {intl.formatMessage({
          id: 'page.loading',
          defaultMessage: 'Loading…',
        })}
      </p>
    </Page>
  )
}

/** Stands in for a page whose route couldn't load, and loads it again when asked. */
export function RouteFailure() {
  const intl = useIntl()
  const router = useRouter()
  const { reset } = useQueryErrorResetBoundary()

  // So that the page's `useSuspenseQuery` asks again, rather than throwing what it last
  // failed with.
  useEffect(() => {
    reset()
  }, [reset])

  return (
    <Page>
      <p role="alert">
        {intl.formatMessage({
          id: 'page.failed',
          defaultMessage:
            "We couldn't load this page. Please try again in a moment.",
        })}
      </p>
      <Button
        onPress={() => {
          void router.invalidate()
        }}
      >
        {intl.formatMessage({
          id: 'page.retry',
          defaultMessage: 'Try again',
        })}
      </Button>
    </Page>
  )
}
