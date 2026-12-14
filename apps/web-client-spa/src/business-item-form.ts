import type { components } from '@bryandrenner/api-client/public'
import { parseAbsolute, type ZonedDateTime } from '@internationalized/date'
import type { IntlShape } from 'react-intl'
import { z } from 'zod'

export type BusinessItem = components['schemas']['BusinessItemResponse']

// Every field, though the API lets a request leave some out, since one that an update
// leaves out is emptied. So a field that the form forgets fails to compile.
export type BusinessItemRequest = Required<
  components['schemas']['BusinessItemRequest']
>
export type BusinessItemUpdateRequest = Required<
  components['schemas']['BusinessItemUpdateRequest']
>

/**
 * What the form holds, as the user enters it. Dates are in the browser's time zone,
 * until users can choose their own.
 */
export interface BusinessItemValues {
  /** Whether it's a draft, which may leave out every field but its canonical ID. */
  draft: boolean
  canonicalId: string
  name: string
  start: ZonedDateTime | null
  end: ZonedDateTime | null
  measure: string
  rank: string
  tier: string
  notes: string
}

/** Each field that can have an error, by the name that the API's errors key it by. */
export type BusinessItemField = Exclude<keyof BusinessItemValues, 'draft'>

/** Each field that editing can change, which is every one but the canonical ID. */
export type EditableField = Exclude<keyof BusinessItemValues, 'canonicalId'>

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
  draft: false,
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
const BEFORE_START = 'beforeStart'

const dateTime = z.custom<ZonedDateTime>((value) => value != null, REQUIRED)

/**
 * The API's rules for a BusinessItem, but uniqueness, so that the user sees each mistake
 * as they make it. The API checks them again, and stays the authority. A draft's empty
 * fields are left out by `fieldErrorCodes`, rather than here.
 */
export const businessItemSchema = z
  .object({
    draft: z.boolean(),
    canonicalId: z
      .string()
      .trim()
      .min(1, REQUIRED)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, INVALID)
      .max(CANONICAL_ID_MAX_LENGTH, INVALID),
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

/**
 * What's wrong with each field, as its first error's code, by the field's name. A
 * draft's empty field has no error, as the API leaves it out, but its canonical ID,
 * which names it, is still required. What a draft has is checked as any item's is.
 */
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
    if (values.draft && field !== 'canonicalId' && isEmpty(values[field])) {
      continue
    }
    codes[field] ??= issue.message
  }
  return codes
}

/** What the API takes, from values that pass the schema, with each empty field as `null`. */
export function toRequest(values: BusinessItemValues): BusinessItemRequest {
  return { canonicalId: values.canonicalId.trim(), ...toUpdateable(values) }
}

/** What the form starts with, to change an item, with its times in the time zone. */
export function toValues(
  item: BusinessItem,
  timeZone: string,
): BusinessItemValues {
  return {
    draft: item.draft,
    canonicalId: item.canonicalId,
    name: item.name ?? '',
    start: item.start === null ? null : parseAbsolute(item.start, timeZone),
    end: item.end === null ? null : parseAbsolute(item.end, timeZone),
    measure: item.measure ?? '',
    rank: item.rank === null ? '' : String(item.rank),
    tier: item.tier ?? '',
    notes: item.notes ?? '',
  }
}

/**
 * The fields whose values differ from the item's, in the form's order, such as what a
 * user edited, ignoring the spaces around text, which saving trims.
 */
export function editedFields(
  values: BusinessItemValues,
  item: BusinessItem,
  timeZone: string,
): EditableField[] {
  const original = toValues(item, timeZone)
  return EDITABLE_FIELDS.filter(
    (field) => !isSameValue(values[field], original[field]),
  )
}

/**
 * Whether a user has changed what the form started with, in any field, ignoring the
 * spaces around text, which saving trims.
 */
export function hasEdits(
  values: BusinessItemValues,
  initialValues: BusinessItemValues,
): boolean {
  return ALL_FIELDS.some(
    (field) => !isSameValue(values[field], initialValues[field]),
  )
}

/**
 * What the API takes to change the item, which is everything but its canonical ID. A time
 * that isn't edited is sent as it was, since the API keeps more digits of it than the form
 * does.
 */
export function toUpdateRequest(
  values: BusinessItemValues,
  item: BusinessItem,
): BusinessItemUpdateRequest {
  const request = toUpdateable(values)
  return {
    ...request,
    start: isSameTime(values.start, item.start) ? item.start : request.start,
    end: isSameTime(values.end, item.end) ? item.end : request.end,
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
    case 'canonicalId.taken':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.taken',
        defaultMessage:
          'Another business item in your team has this canonical ID.',
      })
    case 'canonicalId.takenInTrash':
      return intl.formatMessage({
        id: 'businessItems.canonicalId.takenInTrash',
        defaultMessage:
          'A business item in your trash has this canonical ID. Restore it, or choose another.',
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
        defaultMessage: 'Another business item in your team has this rank.',
      })
    case 'rank.takenInTrash':
      return intl.formatMessage({
        id: 'businessItems.rank.takenInTrash',
        defaultMessage:
          'A business item in your trash has this rank. Restore it, or choose another.',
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

const EDITABLE_FIELDS: readonly EditableField[] = [
  'draft',
  'name',
  'start',
  'end',
  'measure',
  'rank',
  'tier',
  'notes',
]

const ALL_FIELDS: readonly (keyof BusinessItemValues)[] = [
  'canonicalId',
  ...EDITABLE_FIELDS,
]

function isSameValue(
  value: BusinessItemValues[keyof BusinessItemValues],
  other: BusinessItemValues[keyof BusinessItemValues],
): boolean {
  if (typeof value === 'string' && typeof other === 'string') {
    return value.trim() === other.trim()
  }
  if (typeof value === 'object' && typeof other === 'object') {
    return value === null || other === null
      ? value === other
      : value.compare(other) === 0
  }
  return value === other
}

function isEmpty(value: BusinessItemValues[BusinessItemField]): boolean {
  return value === null || (typeof value === 'string' && value.trim() === '')
}

// Every field but the canonical ID, which can't be changed.
function toUpdateable(values: BusinessItemValues): BusinessItemUpdateRequest {
  const rank = values.rank.trim()
  return {
    name: textOrNull(values.name),
    start: values.start?.toAbsoluteString() ?? null,
    end: values.end?.toAbsoluteString() ?? null,
    measure: textOrNull(values.measure),
    rank: rank === '' ? null : Number(rank),
    tier: textOrNull(values.tier),
    notes: textOrNull(values.notes),
    draft: values.draft,
  }
}

function isSameTime(value: ZonedDateTime | null, time: string | null): boolean {
  return (
    value !== null &&
    time !== null &&
    value.compare(parseAbsolute(time, value.timeZone)) === 0
  )
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}
