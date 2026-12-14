import { Page, PageHeading } from '@workspace/ui/components/page'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { attempt } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import { RouterLinkButton } from '../router-links.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { EMPTY_VALUES, toRequest } from './business-item-form.ts'
import { BusinessItemForm } from './business-item-form-view.tsx'
import { businessItemQueries } from './business-item-queries.ts'
import { useLastListSearch } from './last-business-item-list-search.ts'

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
    <Page>
      <BackToBusinessItemsLink />
      <PageHeading>
        {intl.formatMessage({
          id: 'businessItems.new.heading',
          defaultMessage: 'Add a business item',
        })}
      </PageHeading>
      <BusinessItemForm
        initialValues={EMPTY_VALUES}
        isNew
        save={(values) =>
          attempt(() =>
            publicApi.POST('/business-items', { body: toRequest(values) }),
          )
        }
        onSaved={(item) => {
          queryClient.setQueryData(
            businessItemQueries.byCanonicalId(item.canonicalId).queryKey,
            item,
          )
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
    </Page>
  )
}
