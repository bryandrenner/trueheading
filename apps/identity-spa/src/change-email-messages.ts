import { defineMessages, type NoMessageValues } from 'react-intl'

/**
 * What both of the pages that change an email say, so that each says it the same. The
 * type gives the values that each message takes.
 */
export const changeEmailMessages = defineMessages<{
  title: { productName: string }
  heading: NoMessageValues
  changed: NoMessageValues
}>({
  title: {
    id: 'changeEmail.title',
    defaultMessage: 'Change your email · {productName}',
  },
  heading: {
    id: 'changeEmail.heading',
    defaultMessage: 'Change your email',
  },
  changed: {
    id: 'changeEmail.changed.heading',
    defaultMessage: 'Your email has changed',
  },
})
