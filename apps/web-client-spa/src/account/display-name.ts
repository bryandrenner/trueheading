import type { IntlShape } from 'react-intl'

/** What the API's `displayName` holds at most, as `DisplayName.MaxLength` says. */
export const DISPLAY_NAME_MAX_LENGTH = 100

/**
 * Whether the API would take a display name, as its `DisplayName` decides: one line, of 1
 * to `DISPLAY_NAME_MAX_LENGTH` characters, once trimmed. The API counts UTF-16 code units,
 * as JavaScript's `length` does, after normalizing to NFC, which can only shorten it.
 */
export function isValidDisplayName(value: string): boolean {
  const name = value.trim()
  return (
    name.length >= 1 &&
    name.length <= DISPLAY_NAME_MAX_LENGTH &&
    !/\p{Cc}/u.test(name)
  )
}

/** What's wrong with a display name that the API refuses, as joining words it too. */
export function displayNameRefusal(intl: IntlShape): string {
  return intl.formatMessage(
    {
      id: 'displayName.invalid',
      defaultMessage:
        'Enter a name of 1 to {maxLength} characters, on one line.',
    },
    { maxLength: DISPLAY_NAME_MAX_LENGTH },
  )
}
