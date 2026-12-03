import { LinkButton } from '@bryandrenner/ui/components/button'
import { useQueryClient } from '@tanstack/react-query'
import { createLink, useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { EMPTY_VALUES, toRequest } from '../business-item-form.ts'
import { BusinessItemForm } from '../business-item-form-view.tsx'
import { businessItemQueryKey } from '../business-item-query.ts'
import { attempt } from '../problem.ts'
import { publicApi } from '../public-api.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

/** Where a user adds a BusinessItem to their team. Once saved, it shows the item. */
export function NewBusinessItemPage() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'businessItems.new.heading',
          defaultMessage: 'Add a business item',
        })}
      </h1>
      <BusinessItemForm
        initialValues={EMPTY_VALUES}
        isNew
        save={(values) =>
          attempt(() =>
            publicApi.POST('/business-items', { body: toRequest(values) }),
          )
        }
        onSaved={(item) => {
          queryClient.setQueryData(businessItemQueryKey(item.canonicalId), item)
          void navigate({
            to: '/business-items/$canonicalId',
            params: { canonicalId: item.canonicalId },
          })
        }}
        cancel={
          <RouterLinkButton to="/" variant="outline">
            {intl.formatMessage({
              id: 'businessItems.new.cancel',
              defaultMessage: 'Cancel',
            })}
          </RouterLinkButton>
        }
      />
    </main>
  )
}
