import type { IntlShape } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import { RouterLink } from '../router-links.ts'
import type { DataColumn } from '../tables/data-column.ts'
import type { Subitem } from './subitem.ts'
import { subitemAddress } from './subitem-address.ts'
import { subitemLabel } from './subitem-label.ts'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'

type Column = DataColumn<Subitem>

// Each minimum width fits the column's label beside its header's options button, and
// DATE_TIME_WIDTH fits a date and time, such as "Sep 30, 2026, 12:45 PM".
const DATE_TIME_WIDTH = 190

/**
 * The columns that the tables of a business item's subitems choose from, each by its
 * field, with what it shows of a subitem, in the browser's time zone. Each table chooses
 * which it has, and which start hidden.
 */
export function subitemColumns(intl: IntlShape, businessItem: BusinessItem) {
  const notSet = intl.formatMessage(subitemMessages.notSet)
  const dateTime = (value: string | null) =>
    value === null
      ? notSet
      : intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })

  return {
    // Its link names the row, and opens the subitem in another tab, which the row can't.
    canonicalId: {
      id: 'canonicalId',
      label: intl.formatMessage(subitemMessages.canonicalId),
      isRowHeader: true,
      isHideable: false,
      minWidth: 140,
      cell: (subitem) => (
        <RouterLink {...subitemAddress(businessItem, subitem)}>
          {subitemLabel(intl, subitem)}
        </RouterLink>
      ),
    },
    name: {
      id: 'name',
      label: intl.formatMessage(subitemMessages.name),
      minWidth: 120,
      cell: (subitem) => subitem.name ?? notSet,
    },
    month: {
      id: 'month',
      label: intl.formatMessage(subitemMessages.month),
      minWidth: 100,
      cell: (subitem) =>
        subitem.month === null ? notSet : formatMonth(intl, subitem.month),
    },
    createdAt: {
      id: 'createdAt',
      label: intl.formatMessage(subitemMessages.created),
      minWidth: DATE_TIME_WIDTH,
      cell: (subitem) => dateTime(subitem.createdAt),
    },
    updatedAt: {
      id: 'updatedAt',
      label: intl.formatMessage(subitemMessages.updated),
      minWidth: DATE_TIME_WIDTH,
      cell: (subitem) => dateTime(subitem.updatedAt),
    },
    deletedAt: {
      id: 'deletedAt',
      label: intl.formatMessage({
        id: 'subitems.trash.deletedAt',
        defaultMessage: 'Deleted',
      }),
      minWidth: DATE_TIME_WIDTH,
      cell: (subitem) => dateTime(subitem.deletedAt),
    },
  } satisfies Record<string, Column>
}
