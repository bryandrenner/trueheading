import { defineMessages, type IntlShape } from 'react-intl'
import type { BusinessItem } from './business-item.ts'

const messages = defineMessages({
  untitled: {
    id: 'businessItems.item.untitled',
    defaultMessage: 'Untitled draft',
  },
})

/**
 * What names the item in text, such as in a toast, or a table's link to it: its canonical
 * ID, or, for a draft that leaves it out, that it's untitled.
 */
export function businessItemLabel(
  intl: IntlShape,
  item: Pick<BusinessItem, 'canonicalId'>,
): string {
  return item.canonicalId ?? intl.formatMessage(messages.untitled)
}
