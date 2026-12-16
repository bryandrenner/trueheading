import type { IntlShape } from 'react-intl'
import { RouterLinkButton } from '../router-links.ts'
import type { DataColumn } from '../tables/data-column.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemAddress } from './business-item-address.ts'
import { businessItemLabel } from './business-item-label.ts'
import { businessItemMessages } from './business-item-messages.ts'

type Column = DataColumn<BusinessItem>

// Each minimum width fits the column's label beside its header's sort arrow and options
// button, and DATE_TIME_WIDTH fits a date and time, such as "Sep 30, 2026, 12:45 PM".
const DATE_TIME_WIDTH = 190

/**
 * The columns that the tables of BusinessItems choose from, each by its field, with what
 * it shows of an item, in the browser's time zone. Each table chooses which it has,
 * which of them it sorts by, and which start hidden.
 */
export function businessItemColumns(intl: IntlShape) {
  const notSet = intl.formatMessage(businessItemMessages.notSet)
  const dateTime = (value: string | null) =>
    value === null
      ? notSet
      : intl.formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })

  return {
    // Its link names the row, and opens the item in another tab, which the row can't.
    canonicalId: {
      id: 'canonicalId',
      label: intl.formatMessage(businessItemMessages.canonicalId),
      isRowHeader: true,
      isHideable: false,
      minWidth: 160,
      cell: (item) => (
        <RouterLinkButton
          {...businessItemAddress(item)}
          variant="link"
          className="h-auto px-0"
        >
          {businessItemLabel(intl, item)}
        </RouterLinkButton>
      ),
    },
    name: {
      id: 'name',
      label: intl.formatMessage(businessItemMessages.name),
      minWidth: 120,
      cell: (item) => item.name ?? notSet,
    },
    start: {
      id: 'start',
      label: intl.formatMessage(businessItemMessages.start),
      minWidth: DATE_TIME_WIDTH,
      cell: (item) => dateTime(item.start),
    },
    end: {
      id: 'end',
      label: intl.formatMessage(businessItemMessages.end),
      minWidth: DATE_TIME_WIDTH,
      cell: (item) => dateTime(item.end),
    },
    measure: {
      id: 'measure',
      label: intl.formatMessage(businessItemMessages.measure),
      minWidth: 120,
      cell: (item) => item.measure ?? notSet,
    },
    rank: {
      id: 'rank',
      label: intl.formatMessage(businessItemMessages.rank),
      minWidth: 100,
      cell: (item) =>
        item.rank === null ? notSet : intl.formatNumber(item.rank),
    },
    tier: {
      id: 'tier',
      label: intl.formatMessage(businessItemMessages.tier),
      minWidth: 90,
      cell: (item) => item.tier ?? notSet,
    },
    createdAt: {
      id: 'createdAt',
      label: intl.formatMessage(businessItemMessages.created),
      minWidth: DATE_TIME_WIDTH,
      cell: (item) => dateTime(item.createdAt),
    },
    updatedAt: {
      id: 'updatedAt',
      label: intl.formatMessage(businessItemMessages.updated),
      minWidth: DATE_TIME_WIDTH,
      cell: (item) => dateTime(item.updatedAt),
    },
    deletedAt: {
      id: 'deletedAt',
      label: intl.formatMessage({
        id: 'businessItems.trash.deletedAt',
        defaultMessage: 'Deleted',
      }),
      minWidth: DATE_TIME_WIDTH,
      cell: (item) => dateTime(item.deletedAt),
    },
  } satisfies Record<string, Column>
}
