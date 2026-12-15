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
})
