import { BackIcon } from '@workspace/ui/components/icons'
import { useIntl } from 'react-intl'
import { RouterLink } from '../router-links.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemMessages } from './business-item-messages.ts'
import { useLastListSearch } from './last-business-item-list-search.ts'

// Each page below the list has one, above its heading, which names the page above it,
// and goes there, whichever way the user arrived, as a breadcrumb of one step does,
// rather than repeating the browser's back button.

/** Back to the list, sorted and filtered as the user last left it in the tab. */
export function BackToBusinessItemsLink() {
  const intl = useIntl()
  const search = useLastListSearch()

  return (
    <RouterLink to="/business-items" search={search}>
      <BackIcon />
      {intl.formatMessage(businessItemMessages.listHeading)}
    </RouterLink>
  )
}

/** Back to the trash, from a trashed item's page. */
export function BackToTrashLink() {
  const intl = useIntl()

  return (
    <RouterLink to="/business-items/~/trash">
      <BackIcon />
      {intl.formatMessage(businessItemMessages.trashHeading)}
    </RouterLink>
  )
}

/** Back to the drafts, from a draft's page. */
export function BackToDraftsLink() {
  const intl = useIntl()

  return (
    <RouterLink to="/business-items/~/drafts">
      <BackIcon />
      {intl.formatMessage(businessItemMessages.draftsHeading)}
    </RouterLink>
  )
}

/**
 * Back to where the page of an item outside the trash is listed: the drafts, for a
 * draft's, or the list, for a finished item's.
 */
export function BackFromItemLink({ item }: { item: BusinessItem }) {
  return item.draft ? <BackToDraftsLink /> : <BackToBusinessItemsLink />
}
