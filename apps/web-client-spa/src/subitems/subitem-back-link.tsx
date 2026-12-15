import { BackIcon } from '@workspace/ui/components/icons'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemAddress } from '../business-items/business-item-address.ts'
import { businessItemLabel } from '../business-items/business-item-label.ts'
import { RouterLink } from '../router-links.ts'
import { subitemDraftsAddress, subitemTrashAddress } from './subitem-address.ts'
import { subitemMessages } from './subitem-messages.ts'

/**
 * Back to the business item's page, from a page under it, named as the item's page heads
 * it, as each page's back link names the page above it.
 */
export function BackToBusinessItemLink({ item }: { item: BusinessItem }) {
  const intl = useIntl()

  return (
    <RouterLink {...businessItemAddress(item)}>
      <BackIcon />
      {item.name ?? businessItemLabel(intl, item)}
    </RouterLink>
  )
}

/** Back to the business item's subitem drafts, from a draft's page. */
export function BackToSubitemDraftsLink({ item }: { item: BusinessItem }) {
  const intl = useIntl()

  return (
    <RouterLink {...subitemDraftsAddress(item)}>
      <BackIcon />
      {intl.formatMessage(subitemMessages.draftsHeading)}
    </RouterLink>
  )
}

/** Back to the business item's subitem trash, from a trashed subitem's page. */
export function BackToSubitemTrashLink({ item }: { item: BusinessItem }) {
  const intl = useIntl()

  return (
    <RouterLink {...subitemTrashAddress(item)}>
      <BackIcon />
      {intl.formatMessage(subitemMessages.trashHeading)}
    </RouterLink>
  )
}
