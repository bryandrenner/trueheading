import type { IntlShape } from 'react-intl'
import type { Problem } from './json-api.ts'

/**
 * What to tell the visitor, or the user changing their email, about a problem, by its `code`, rather than its English
 * `title`, so that the message can be translated.
 */
export function problemMessage(intl: IntlShape, problem: Problem): string {
  switch (problem.code) {
    case 'tooManySignInEmails':
      return intl.formatMessage({
        id: 'errors.tooManySignInEmails',
        defaultMessage:
          'This address has been sent too many sign-in emails. Try again later.',
      })
    case 'tooManyRequests':
      return intl.formatMessage({
        id: 'errors.tooManyRequests',
        defaultMessage: 'Too many emails were asked for. Try again later.',
      })
    case 'emailNotSent':
      return intl.formatMessage({
        id: 'errors.emailNotSent',
        defaultMessage:
          'The email couldn’t be sent. Try again in a few minutes.',
      })
    case 'signInExpired':
      return intl.formatMessage({
        id: 'errors.signInExpired',
        defaultMessage:
          'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
      })
    case 'wrongCode':
      return intl.formatMessage(
        {
          id: 'errors.wrongCode',
          defaultMessage:
            'That code isn’t right. {attemptsLeft, plural, one {You can try # more time.} other {You can try # more times.}}',
        },
        { attemptsLeft: problem.attemptsLeft ?? 0 },
      )
    case 'tooManyWrongCodes':
      return intl.formatMessage({
        id: 'errors.tooManyWrongCodes',
        defaultMessage:
          'Too many wrong codes were entered. Ask for a new email.',
      })
    case 'signedOut':
      return intl.formatMessage({
        id: 'errors.signedOut',
        defaultMessage:
          'Your sign-in has ended. Continue to sign in again, then change your email.',
      })
    case 'currentEmail':
      return intl.formatMessage({
        id: 'errors.currentEmail',
        defaultMessage: 'That’s your email already. Enter a different one.',
      })
    case 'tooManyEmailChangeEmails':
      return intl.formatMessage({
        id: 'errors.tooManyEmailChangeEmails',
        defaultMessage:
          'This address has been sent too many emails to change to it. Try again later.',
      })
    case 'emailChangeExpired':
      return intl.formatMessage({
        id: 'errors.emailChangeExpired',
        defaultMessage:
          'This link or code has expired, been used, or been replaced by a newer email. Ask for a new email.',
      })
    case 'emailTaken':
      return intl.formatMessage({
        id: 'errors.emailTaken',
        defaultMessage:
          'Another account has that email, so yours is unchanged. Use a different email.',
      })
    case 'networkError':
      return intl.formatMessage({
        id: 'errors.networkError',
        defaultMessage:
          'You seem to be offline. Check your connection, and try again.',
      })
    default:
      return intl.formatMessage({
        id: 'errors.unexpected',
        defaultMessage: 'Something went wrong. Try again in a few minutes.',
      })
  }
}
