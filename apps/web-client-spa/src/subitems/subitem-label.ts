import { defineMessages, type IntlShape } from 'react-intl'
import type { Subitem } from './subitem.ts'

const messages = defineMessages({
  untitled: {
    id: 'subitems.item.untitled',
    defaultMessage: 'Untitled draft',
  },
})

/**
 * What names the subitem in text, such as a table's link to it: its canonical ID, or, for
 * a draft that leaves it out, that it's untitled.
 */
export function subitemLabel(
  intl: IntlShape,
  subitem: Pick<Subitem, 'canonicalId'>,
): string {
  return subitem.canonicalId ?? intl.formatMessage(messages.untitled)
}
