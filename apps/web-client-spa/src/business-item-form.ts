import type { components } from '@bryandrenner/api-client/public'
import type { ZonedDateTime } from '@internationalized/date'
import type { IntlShape } from 'react-intl'
import { z } from 'zod'

export type BusinessItem = components['schemas']['BusinessItem']
export type BusinessItemRequest = components['schemas']['BusinessItemRequest']

/**
 * What the form holds, as the user enters it. Dates are in the browser's time zone,
 * until users can choose their own.
 */
export interface BusinessItemValues {
  canonicalId: string
  name: string
  start: ZonedDateTime | null
  end: ZonedDateTime | null
  measure: string
  rank: string
  tier: string
  notes: string
}

/** Each field, by the name that the API's errors key it by. */
export type BusinessItemField = keyof BusinessItemValues

export const FIELDS: readonly BusinessItemField[] = [
  'canonicalId',
  'name',
  'start',
  'end',
  'measure',
  'rank',
  'tier',
  'notes',
]

export const EMPTY_VALUES: BusinessItemValues = {
  canonicalId: '',
  name: '',
  start: null,
  end: null,
  measure: '',
  rank: '',
  tier: '',
  notes: '',
}

export const TIERS = ['A', 'B', 'C'] as const

// The API's limits, as `BusinessItemContent` holds them.
export const CANONICAL_ID_MAX_LENGTH = 64
export const NAME_MAX_LENGTH = 200
export const NOTES_MAX_LENGTH = 4000
const RANK_MAX = 2_147_483_647
const MEASURE_DIGITS_BEFORE_POINT = 14
const MEASURE_DIGITS_AFTER_POINT = 4

// The codes of the errors that a field can have, as the API's `errorCodes` say them.
// Each schema's message is its code, which `fieldErrorMessage` words.
const REQUIRED = 'required'
const INVALID = 'invalid'
const RESERVED = 'reserved'
const BEFORE_START = 'beforeStart'

// The canonical IDs that name the web client's pages beside an item's.
const RESERVED_CANONICAL_IDS = ['new', 'trash']

const dateTime = z.custom<ZonedDateTime>((value) => value != null, REQUIRED)

/**
 * The API's rules for a BusinessItem, but uniqueness, so that the user sees each mistake
 * as they make it. The API checks them again, and stays the authority.
 */
export const businessItemSchema = z
  .object({
    canonicalId: z
      .string()
      .trim()
      .min(1, REQUIRED)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, INVALID)
      .max(CANONICAL_ID_MAX_LENGTH, INVALID)
      .refine(
        (value) => !RESERVED_CANONICAL_IDS.includes(value.toLowerCase()),
        RESERVED,
      ),
    name: z
      .string()
      .trim()
      .min(1, REQUIRED)
      .max(NAME_MAX_LENGTH, INVALID)
      .refine((value) => !/\p{Cc}/u.test(value), INVALID),
    start: dateTime,
    end: dateTime,
    measure: z
      .string()
      .trim()
      .min(1, REQUIRED)
      .regex(
        new RegExp(
          `^-?[0-9]{1,${String(MEASURE_DIGITS_BEFORE_POINT)}}(\\.[0-9]{1,${String(MEASURE_DIGITS_AFTER_POINT)}})?$`,
        ),
        INVALID,
      ),
    rank: z
      .string()
      .trim()
      .min(1, REQUIRED)
      .regex(/^[0-9]+$/, INVALID)
      .refine((value) => {
        const rank = Number(value)
        return rank >= 1 && rank <= RANK_MAX
      }, INVALID),
    tier: z
      .string()
      .min(1, REQUIRED)
      .refine(
        (value) => value === '' || (TIERS as readonly string[]).includes(value),
        INVALID,
      ),
    notes: z
      .string()
      .trim()
      .max(NOTES_MAX_LENGTH, INVALID)
      .refine((value) => !/[^\P{Cc}\n\r\t]/u.test(value), INVALID),
  })
  .refine(({ start, end }) => end.compare(start) >= 0, {
    path: ['end'],
    message: BEFORE_START,
    // Even when another field has a mistake, so that each shows at once.
    when: ({ value }) => {
      const { start, end } = value as Partial<BusinessItemValues>
      return start != null && end != null
    },
  })

/** What's wrong with each field, as its first error's code, by the field's name. */
export function fieldErrorCodes(
  values: BusinessItemValues,
): Partial<Record<BusinessItemField, string>> {
  const result = businessItemSchema.safeParse(values)
  const codes: Partial<Record<BusinessItemField, string>> = {}
  if (result.success) {
    return codes
  }

  for (const issue of result.error.issues) {
    const field = issue.path[0] as BusinessItemField
    codes[field] ??= issue.message
  }
  return codes
}

/** What the API takes, from values that pass the schema. */
export function toRequest(values: BusinessItemValues): BusinessItemRequest {
  const notes = values.notes.trim()
  return {
    canonicalId: values.canonicalId.trim(),
    name: values.name.trim(),
    start: values.start?.toAbsoluteString() ?? null,
    end: values.end?.toAbsoluteString() ?? null,
    measure: values.measure.trim(),
    rank: Number(values.rank.trim()),
    tier: values.tier,
    notes: notes === '' ? null : notes,
  }
}

/**
 * What's wrong with a field, in the user's language, from its code, whether the
 * schema found it, or the API did.
 */
export function fieldErrorMessage(
  intl: IntlShape,
  field: BusinessItemField,
  code: string,
): string {
  switch (`${field}.${code}`) {
    case 'canonicalId.required':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.required',
        defaultMessage: 'Enter a canonical ID.',
      })
    case 'canonicalId.invalid':
      return intl.formatMessage(
        {
          id: 'businessItems.canonicalId.invalid',
          defaultMessage:
            'Use 1 to {maxLength} letters, digits, dots, underscores, and hyphens, starting with a letter or digit.',
        },
        { maxLength: CANONICAL_ID_MAX_LENGTH },
      )
    case 'canonicalId.reserved':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.reserved',
        defaultMessage: 'This canonical ID is reserved. Choose another.',
      })
    case 'canonicalId.taken':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.taken',
        defaultMessage: 'Another item in your team has this canonical ID.',
      })
    case 'name.required':
      return intl.formatMessage({
        id: 'businessItems.name.required',
        defaultMessage: 'Enter a name.',
      })
    case 'name.invalid':
      return intl.formatMessage(
        {
          id: 'businessItems.name.invalid',
          defaultMessage:
            'Enter a name of at most {maxLength} characters, on one line.',
        },
        { maxLength: NAME_MAX_LENGTH },
      )
    case 'start.required':
      return intl.formatMessage({
        id: 'businessItems.start.required',
        defaultMessage: 'Enter when it starts.',
      })
    case 'end.required':
      return intl.formatMessage({
        id: 'businessItems.end.required',
        defaultMessage: 'Enter when it ends.',
      })
    case 'end.beforeStart':
      return intl.formatMessage({
        id: 'businessItems.end.beforeStart',
        defaultMessage: 'Enter an end that isn’t before the start.',
      })
    case 'measure.required':
      return intl.formatMessage({
        id: 'businessItems.measure.required',
        defaultMessage: 'Enter a measure.',
      })
    case 'measure.invalid':
      return intl.formatMessage(
        {
          id: 'businessItems.measure.invalid',
          defaultMessage:
            'Enter a number, such as 12.5, with at most {before} digits before the point, and {after} after it.',
        },
        {
          before: MEASURE_DIGITS_BEFORE_POINT,
          after: MEASURE_DIGITS_AFTER_POINT,
        },
      )
    case 'rank.required':
      return intl.formatMessage({
        id: 'businessItems.rank.required',
        defaultMessage: 'Enter a rank.',
      })
    case 'rank.invalid':
      return intl.formatMessage(
        {
          id: 'businessItems.rank.invalid',
          defaultMessage: 'Enter a whole number from 1 to {max, number}.',
        },
        { max: RANK_MAX },
      )
    case 'rank.taken':
      return intl.formatMessage({
        id: 'businessItems.rank.taken',
        defaultMessage: 'Another item in your team has this rank.',
      })
    case 'tier.required':
      return intl.formatMessage({
        id: 'businessItems.tier.required',
        defaultMessage: 'Choose a tier.',
      })
    case 'tier.invalid':
      return intl.formatMessage({
        id: 'businessItems.tier.invalid',
        defaultMessage: 'Choose tier A, B, or C.',
      })
    case 'notes.invalid':
      return intl.formatMessage(
        {
          id: 'businessItems.notes.invalid',
          defaultMessage:
            'Enter notes of at most {maxLength, number} characters.',
        },
        { maxLength: NOTES_MAX_LENGTH },
      )
    default:
      // A code that this client doesn't know yet, from a newer API.
      return intl.formatMessage({
        id: 'businessItems.field.invalid',
        defaultMessage: 'Check this field.',
      })
  }
}
