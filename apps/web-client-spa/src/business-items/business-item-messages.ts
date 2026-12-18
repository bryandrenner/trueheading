import { defineMessages } from 'react-intl'

/** What more than one module says about BusinessItems, so that each says it the same. */
export const businessItemMessages = defineMessages({
  listHeading: {
    id: 'businessItems.list.heading',
    defaultMessage: 'Business items',
  },
  trashHeading: {
    id: 'businessItems.trash.heading',
    defaultMessage: 'Trash',
  },
  draftsHeading: {
    id: 'businessItems.drafts.heading',
    defaultMessage: 'Drafts',
  },
  canonicalId: {
    id: 'businessItems.canonicalId.label',
    defaultMessage: 'Canonical ID',
  },
  name: {
    id: 'businessItems.name.label',
    defaultMessage: 'Name',
  },
  start: {
    id: 'businessItems.start.label',
    defaultMessage: 'Start',
  },
  end: {
    id: 'businessItems.end.label',
    defaultMessage: 'End',
  },
  measure: {
    id: 'businessItems.measure.label',
    defaultMessage: 'Measure',
  },
  rank: {
    id: 'businessItems.rank.label',
    defaultMessage: 'Rank',
  },
  tier: {
    id: 'businessItems.tier.label',
    defaultMessage: 'Tier',
  },
  // The form's own label for them says that they're optional.
  notes: {
    id: 'businessItems.notes.term',
    defaultMessage: 'Notes',
  },
  // When it was added.
  created: {
    id: 'businessItems.item.created',
    defaultMessage: 'Added',
  },
  // When it was last changed.
  updated: {
    id: 'businessItems.item.updated',
    defaultMessage: 'Last changed',
  },
  // Only a draft leaves a field out.
  notSet: {
    id: 'businessItems.item.notSet',
    defaultMessage: 'Not set',
  },
  add: {
    id: 'businessItems.addItem',
    defaultMessage: 'Add a business item',
  },
  // Once the user's edits to an item are saved.
  saved: {
    id: 'businessItems.edit.saved',
    defaultMessage: 'Your changes are saved.',
  },
  // On the page of a draft, or of a trashed item, which is found by its ID.
  notFoundById: {
    id: 'businessItems.item.notFoundById',
    defaultMessage: 'No business item of yours has this ID.',
  },
  restore: {
    id: 'businessItems.trash.restore',
    defaultMessage: 'Restore',
  },
  restoreAsDraft: {
    id: 'businessItems.trash.restoreAsDraft',
    defaultMessage: 'Restore as a draft',
  },
  // When deleting or restoring an item is refused, since it has a newer version.
  changedSinceLoaded: {
    id: 'businessItems.trash.changed',
    defaultMessage:
      'This business item changed after you loaded it, so nothing was done. Check it, then try again.',
  },
  loadMore: {
    id: 'businessItems.list.loadMore',
    defaultMessage: 'Load more',
  },
  retry: {
    id: 'businessItems.list.retry',
    defaultMessage: 'Try again',
  },
})

/**
 * How many BusinessItems a list shows. Apart from the others, since each of these takes
 * a value, whose type only `defineMessages`' type argument can give.
 */
export const businessItemCountMessages = defineMessages<{
  count: { count: number }
  countWithMore: { count: number }
}>({
  count: {
    id: 'businessItems.list.count',
    defaultMessage:
      '{count, plural, one {# business item shown.} other {# business items shown.}}',
  },
  countWithMore: {
    id: 'businessItems.list.countWithMore',
    defaultMessage:
      '{count, plural, one {# business item shown.} other {# business items shown.}} There are more to load.',
  },
})

/** What says that an item is restored, from its page in the trash or from a toast. */
export const businessItemRestoredMessages = defineMessages<{
  restoredToast: { item: string }
  restoredAsDraftToast: { item: string }
}>({
  restoredToast: {
    id: 'businessItems.trash.restoredToast',
    defaultMessage: 'Restored {item}.',
  },
  restoredAsDraftToast: {
    id: 'businessItems.trash.restoredAsDraftToast',
    defaultMessage: 'Restored {item} as a draft.',
  },
})
