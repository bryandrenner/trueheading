import { Button } from '@bryandrenner/ui/components/button'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { partOfDay } from '../part-of-day.ts'

/**
 * The placeholder page. Its greeting comes from the browser's clock until the
 * web client calls the API.
 */
export function HomePage() {
  const intl = useIntl()
  const [now, setNow] = useState(() => new Date())

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'home.heading',
          defaultMessage: 'B2C Starter',
        })}
      </h1>
      <p role="status">
        {intl.formatMessage(
          {
            id: 'home.greeting',
            defaultMessage:
              '{partOfDay, select, morning {Good morning} afternoon {Good afternoon} other {Good evening}}',
          },
          { partOfDay: partOfDay(now) },
        )}
      </p>
      <Button
        onPress={() => {
          setNow(new Date())
        }}
      >
        {intl.formatMessage({
          id: 'home.refreshGreeting',
          defaultMessage: 'Refresh the greeting',
        })}
      </Button>
    </main>
  )
}
