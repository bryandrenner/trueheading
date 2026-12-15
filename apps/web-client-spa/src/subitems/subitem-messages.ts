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
  // The page that lists a business item's subitem drafts, and the links to it.
  draftsHeading: {
    id: 'subitems.drafts.heading',
    defaultMessage: 'Subitem drafts',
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
})
