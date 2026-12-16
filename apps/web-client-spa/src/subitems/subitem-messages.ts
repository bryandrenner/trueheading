import { defineMessages } from 'react-intl'

/** What more than one module says about subitems, so that each says it the same. */
export const subitemMessages = defineMessages({
  heading: {
    id: 'subitems.heading',
    defaultMessage: 'Subitems',
  },
  add: {
    id: 'subitems.add',
    defaultMessage: 'Add a subitem',
  },
  canonicalId: {
    id: 'subitems.canonicalId.label',
    defaultMessage: 'Canonical ID',
  },
  name: {
    id: 'subitems.name.label',
    defaultMessage: 'Name',
  },
  // The month of the year, in the form, and the year and month, on the subitem's page.
  month: {
    id: 'subitems.month.label',
    defaultMessage: 'Month',
  },
  year: {
    id: 'subitems.year.label',
    defaultMessage: 'Year',
  },
  // The page that lists a business item's subitem drafts, the links back to it, and the
  // name of the link to it beside the subitems' heading.
  draftsHeading: {
    id: 'subitems.drafts.heading',
    defaultMessage: 'Subitem drafts',
  },
  // What the link to it beside the subitems' heading shows, since the heading says whose
  // they are. Its name, for assistive technology, is the page's heading, which tells it
  // apart from a draft business item's back link, Drafts.
  draftsLink: {
    id: 'subitems.drafts.link',
    defaultMessage: 'Drafts',
  },
  // When it was added.
  created: {
    id: 'subitems.created',
    defaultMessage: 'Added',
  },
  // When it was last changed.
  updated: {
    id: 'subitems.updated',
    defaultMessage: 'Last changed',
  },
  // Only a draft leaves a field out.
  notSet: {
    id: 'subitems.item.notSet',
    defaultMessage: 'Not set',
  },
  // Once the user's edits to a subitem are saved.
  saved: {
    id: 'subitems.saved',
    defaultMessage: 'Your changes are saved.',
  },
  notFoundHeading: {
    id: 'subitems.notFound.heading',
    defaultMessage: 'Subitem not found',
  },
  // On a subitem's page, or its trash's, while its business item is in the trash, which
  // keeps its subitems as they are.
  businessItemInTrash: {
    id: 'subitems.businessItemInTrash',
    defaultMessage:
      'Its business item is in the trash, so it can’t be changed. Restore the business item first.',
  },
  // The page that lists a business item's subitem trash, the links back to it, and the
  // name of the link to it beside the subitems' heading.
  trashHeading: {
    id: 'subitems.trash.heading',
    defaultMessage: 'Subitem trash',
  },
  // What the link to it beside the subitems' heading shows, since the heading says whose
  // they are. Its name, for assistive technology, is the page's heading, which tells it
  // apart from a trashed business item's back link, Trash.
  trashLink: {
    id: 'subitems.trash.link',
    defaultMessage: 'Trash',
  },
  restore: {
    id: 'subitems.trash.restore',
    defaultMessage: 'Restore',
  },
  restoreAsDraft: {
    id: 'subitems.trash.restoreAsDraft',
    defaultMessage: 'Restore as a draft',
  },
  // When deleting or restoring a subitem is refused, since it has a newer version.
  changedSinceLoaded: {
    id: 'subitems.trash.changed',
    defaultMessage:
      'This subitem changed after you loaded it, so nothing was done. Check it, then try again.',
  },
})

/** What says that a subitem is restored, from its page in the trash or from a toast. */
export const subitemRestoredMessages = defineMessages<{
  restoredToast: { subitem: string }
  restoredAsDraftToast: { subitem: string }
}>({
  restoredToast: {
    id: 'subitems.trash.restoredToast',
    defaultMessage: 'Restored {subitem}.',
  },
  restoredAsDraftToast: {
    id: 'subitems.trash.restoredAsDraftToast',
    defaultMessage: 'Restored {subitem} as a draft.',
  },
})
