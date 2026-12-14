import { BackIcon } from '@bryandrenner/ui/components/icons'
import { useIntl } from 'react-intl'
import { RouterLink } from '../router-links.ts'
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
      {intl.formatMessage({
        id: 'businessItems.list.heading',
        defaultMessage: 'Business items',
      })}
    </RouterLink>
  )
}

/** Back to the trash, from a trashed item's page. */
export function BackToTrashLink() {
  const intl = useIntl()

  return (
    <RouterLink to="/business-items/~/trash">
      <BackIcon />
      {intl.formatMessage({
        id: 'businessItems.trash.heading',
        defaultMessage: 'Trash',
      })}
    </RouterLink>
  )
}
