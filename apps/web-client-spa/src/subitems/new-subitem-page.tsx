import { Page, PageHeading } from '@workspace/ui/components/page'
import { useNavigate } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { refusalOf } from '../api/problem.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemAddress } from '../business-items/business-item-address.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { RouterLinkButton } from '../router-links.ts'
import { BackToBusinessItemLink } from './subitem-back-link.tsx'
import { subitemAddress } from './subitem-address.ts'
import { EMPTY_VALUES, type SubitemValues } from './subitem-form.ts'
import { SubitemForm } from './subitem-form-view.tsx'
import { subitemMessages } from './subitem-messages.ts'
import { useCreateSubitem } from './subitem-mutations.ts'

/**
 * Where a user adds a subitem to the business item at the address. Once saved, it shows
 * the subitem. Cancelling goes back to the business item, without asking about edits.
 * When the item isn't at the address, it shows `absent`.
 */
export function NewSubitemPage({ item, absent }: BusinessItemAtAddress) {
  return item === null ? absent : <NewSubitem businessItem={item} />
}

function NewSubitem({ businessItem }: { businessItem: BusinessItem }) {
  const intl = useIntl()
  const create = useCreateSubitem(businessItem)
  const navigate = useNavigate()

  async function save(values: SubitemValues) {
    const result = await create.mutateAsync(values)
    if (result.ok) {
      void navigate({
        ...subitemAddress(businessItem, result.data),
        // The form still holds what was saved.
        ignoreBlocker: true,
      })
    }
  }

  return (
    <Page>
      <BackToBusinessItemLink item={businessItem} />
      <PageHeading>{intl.formatMessage(subitemMessages.add)}</PageHeading>
      <SubitemForm
        initialValues={EMPTY_VALUES}
        isCanonicalIdEditable
        isPending={create.isPending}
        problem={refusalOf(create.data)}
        onSave={(values) => {
          void save(values)
        }}
        cancel={
          <RouterLinkButton
            {...businessItemAddress(businessItem)}
            // Cancelling discards the edits, so it doesn’t ask.
            ignoreBlocker
            variant="outline"
          >
            {intl.formatMessage({
              id: 'subitems.new.cancel',
              defaultMessage: 'Cancel',
            })}
          </RouterLinkButton>
        }
      />
    </Page>
  )
}
