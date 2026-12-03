import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { BackToBusinessItemsLink } from '../business-item-back-links.tsx'
import { EMPTY_VALUES, toRequest } from '../business-item-form.ts'
import { BusinessItemForm } from '../business-item-form-view.tsx'
import { businessItemQueryKey } from '../business-item-query.ts'
import { useLastListSearch } from '../last-business-item-list-search.ts'
import { attempt } from '../problem.ts'
import { publicApi } from '../public-api.ts'
import { RouterLinkButton } from '../router-links.ts'

/**
 * Where a user adds a BusinessItem to their team. Once saved, it shows the item.
 * Cancelling goes back to the list, as the user left it, without asking about edits.
 */
export function NewBusinessItemPage() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const listSearch = useLastListSearch()

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <BackToBusinessItemsLink />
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
            // The form still holds what was saved.
            ignoreBlocker: true,
          })
        }}
        cancel={
          <RouterLinkButton
            to="/business-items"
            search={listSearch}
            // Cancelling discards the edits, so it doesn’t ask.
            ignoreBlocker
            variant="outline"
          >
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
