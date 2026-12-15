import { Page, PageHeading } from '@workspace/ui/components/page'
import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { refusalOf } from '../api/problem.ts'
import { RouterLinkButton } from '../router-links.ts'
import { businessItemAddress } from './business-item-address.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { type BusinessItemValues, EMPTY_VALUES } from './business-item-form.ts'
import { BusinessItemForm } from './business-item-form-view.tsx'
import { useCreateBusinessItem } from './business-item-mutations.ts'
import { useLastListSearch } from './last-business-item-list-search.ts'

/**
 * Where a user adds a BusinessItem to their team. Once saved, it shows the item.
 * Cancelling goes back to the list, as the user left it, without asking about edits.
 */
export function NewBusinessItemPage() {
  const intl = useIntl()
  const create = useCreateBusinessItem()
  const navigate = useNavigate()
  const listSearch = useLastListSearch()

  async function save(values: BusinessItemValues) {
    const result = await create.mutateAsync(values)
    if (result.ok) {
      void navigate({
        // Among the drafts, for a draft.
        ...businessItemAddress(result.data),
        // The form still holds what was saved.
        ignoreBlocker: true,
      })
    }
  }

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
        isCanonicalIdEditable
        isPending={create.isPending}
        problem={refusalOf(create.data)}
        onSave={(values) => {
          void save(values)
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
