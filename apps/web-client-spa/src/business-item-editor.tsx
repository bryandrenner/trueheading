import { Button } from '@bryandrenner/ui/components/button'
import { getLocalTimeZone } from '@internationalized/date'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useIntl } from 'react-intl'
import {
  type BusinessItem,
  toUpdateRequest,
  toValues,
} from './business-item-form.ts'
import { BusinessItemForm } from './business-item-form-view.tsx'
import { businessItemQueryKey } from './business-item-query.ts'
import { attempt } from './problem.ts'
import { publicApi } from './public-api.ts'

/**
 * Where a user changes every field of a BusinessItem but its canonical ID. It saves over
 * only the version that it was given, so the caller keeps giving it the one that editing
 * started from, whatever has been fetched since.
 */
export function BusinessItemEditor({
  item,
  onSaved,
  onCancel,
}: {
  item: BusinessItem
  onSaved: () => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const heading = useRef<HTMLHeadingElement>(null)

  // Since the button that was pressed is gone.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-medium">
        {intl.formatMessage(
          {
            id: 'businessItems.edit.heading',
            defaultMessage: 'Edit {canonicalId}',
          },
          { canonicalId: item.canonicalId },
        )}
      </h1>
      <BusinessItemForm
        initialValues={toValues(item, getLocalTimeZone())}
        isNew={false}
        save={(values) =>
          attempt(() =>
            publicApi.PUT('/business-items/{id}', {
              params: {
                path: { id: item.id },
                header: { 'If-Match': `"${String(item.version)}"` },
              },
              body: toUpdateRequest(values, item),
            }),
          )
        }
        onSaved={(saved) => {
          queryClient.setQueryData(
            businessItemQueryKey(saved.canonicalId),
            saved,
          )
          onSaved()
        }}
        cancel={
          <Button variant="outline" onPress={onCancel}>
            {intl.formatMessage({
              id: 'businessItems.edit.cancel',
              defaultMessage: 'Cancel',
            })}
          </Button>
        }
      />
    </main>
  )
}
