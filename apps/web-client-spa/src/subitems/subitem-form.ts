import type { components } from '@workspace/api-client/public'
import type { IntlShape } from 'react-intl'
import { z } from 'zod'
import type { Subitem } from './subitem.ts'

// Every field, though the API lets a request leave some out, so that a field that the
// form forgets fails to compile.
export type SubitemRequest = Required<components['schemas']['SubitemRequest']>

// Every field but the canonical ID, which a finished subitem keeps, and the API keeps too
// when it's left out.
export type SubitemUpdateRequest = Required<
  Omit<components['schemas']['SubitemUpdateRequest'], 'canonicalId'>
>

/**
 * What the form holds, as the user enters it. The API's month is a year and a month,
 * which the form takes apart, as a month of the year, chosen from a list, and a year.
 */
export interface SubitemValues {
  canonicalId: string
  name: string
  /** The month of the year, from `1` to `12`, as the list's key, or `''` until chosen. */
  month: string
  /** The year, from 1 to 9999, as the user types it. */
  year: string
}

/**
 * Each field that can have an error, by its name. The API's errors key the whole month by
 * `month`, which the form shows on the month of the year.
 */
export type SubitemField = keyof SubitemValues

export const FIELDS: readonly SubitemField[] = [
  'canonicalId',
  'name',
  'month',
  'year',
]

export const EMPTY_VALUES: SubitemValues = {
  canonicalId: '',
  name: '',
  month: '',
  year: '',
}

// The API's limits, as `SubitemContent` holds them.
export const CANONICAL_ID_MAX_LENGTH = 64
export const NAME_MAX_LENGTH = 200
export const YEAR_MIN = 1
export const YEAR_MAX = 9999

// The codes of the errors that a field can have, as the API's `errorCodes` say them.
// Each schema's message is its code, which `fieldErrorMessage` words.
const REQUIRED = 'required'
const INVALID = 'invalid'

/**
 * The API's rules for a subitem, but uniqueness, so that the user sees each mistake as
 * they make it. The API checks them again, and stays the authority.
 */
export const subitemSchema = z.object({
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
  month: z
    .string()
    .min(1, REQUIRED)
    .refine((value) => value === '' || isMonthOfTheYear(value), INVALID),
  year: z
    .string()
    .trim()
    .min(1, REQUIRED)
    .regex(/^[0-9]{1,4}$/, INVALID)
    .refine((value) => Number(value) >= YEAR_MIN, INVALID),
})

/** What's wrong with each field, as its first error's code, by the field's name. */
export function fieldErrorCodes(
  values: SubitemValues,
): Partial<Record<SubitemField, string>> {
  const result = subitemSchema.safeParse(values)
  const codes: Partial<Record<SubitemField, string>> = {}
  if (result.success) {
    return codes
  }

  for (const issue of result.error.issues) {
    codes[issue.path[0] as SubitemField] ??= issue.message
  }
  return codes
}

/** What the API takes, from values that pass the schema. */
export function toRequest(values: SubitemValues): SubitemRequest {
  return {
    canonicalId: values.canonicalId.trim(),
    name: values.name.trim(),
    month: toMonth(values),
  }
}

/**
 * The month that the form's month of the year and year make, as the API writes it, as
 * ISO 8601 writes a year and a month, such as `2027-03`, from values that pass the schema.
 */
export function toMonth(values: Pick<SubitemValues, 'month' | 'year'>): string {
  return `${values.year.trim().padStart(4, '0')}-${values.month.padStart(2, '0')}`
}

/** What the API takes to change a subitem, from values that pass the schema. */
export function toUpdateRequest(values: SubitemValues): SubitemUpdateRequest {
  return { name: values.name.trim(), month: toMonth(values) }
}

/** What the form holds for a subitem, as it is, to change it. */
export function toValues(subitem: Subitem): SubitemValues {
  const [year = '', monthOfYear = ''] = subitem.month.split('-')
  return {
    canonicalId: subitem.canonicalId,
    name: subitem.name,
    // As the list's key, and as a user types a year, without the leading zeros.
    month: String(Number(monthOfYear)),
    year: String(Number(year)),
  }
}

/**
 * Whether a user has changed what the form started with, in any field, ignoring the
 * spaces around text, which saving trims.
 */
export function hasEdits(
  values: SubitemValues,
  initialValues: SubitemValues,
): boolean {
  return FIELDS.some(
    (field) => values[field].trim() !== initialValues[field].trim(),
  )
}

/**
 * Each part of a subitem that a user can change, as a user sees it, rather than as the
 * form takes it apart: its month is its month of the year and its year together.
 */
export type EditableField = 'name' | 'month'

/**
 * The parts whose values differ from the subitem's, in the form's order, such as what a
 * user edited, ignoring the spaces around text, which saving trims. For values that pass
 * the schema.
 */
export function editedFields(
  values: SubitemValues,
  subitem: Subitem,
): EditableField[] {
  const edited = toUpdateRequest(values)
  return (['name', 'month'] as const).filter(
    (field) => edited[field] !== subitem[field],
  )
}

/**
 * What's wrong with a field, in the user's language, from its code, whether the
 * schema found it, or the API did.
 */
export function fieldErrorMessage(
  intl: IntlShape,
  field: SubitemField,
  code: string,
): string {
  switch (`${field}.${code}`) {
    case 'canonicalId.required':
      return intl.formatMessage({
        id: 'subitems.canonicalId.required',
        defaultMessage: 'Enter a canonical ID.',
      })
    case 'canonicalId.invalid':
      return intl.formatMessage(
        {
          id: 'subitems.canonicalId.invalid',
          defaultMessage:
            'Use 1 to {maxLength} letters, digits, dots, underscores, and hyphens, starting with a letter or digit.',
        },
        { maxLength: CANONICAL_ID_MAX_LENGTH },
      )
    case 'canonicalId.taken':
      return intl.formatMessage({
        id: 'subitems.canonicalId.taken',
        defaultMessage:
          'Another subitem of this business item has this canonical ID.',
      })
    case 'name.required':
      return intl.formatMessage({
        id: 'subitems.name.required',
        defaultMessage: 'Enter a name.',
      })
    case 'name.invalid':
      return intl.formatMessage(
        {
          id: 'subitems.name.invalid',
          defaultMessage:
            'Enter a name of at most {maxLength} characters, on one line.',
        },
        { maxLength: NAME_MAX_LENGTH },
      )
    case 'month.required':
      return intl.formatMessage({
        id: 'subitems.month.required',
        defaultMessage: 'Choose a month.',
      })
    case 'month.taken':
      return intl.formatMessage({
        id: 'subitems.month.taken',
        defaultMessage: 'Another subitem of this business item has this month.',
      })
    case 'year.required':
      return intl.formatMessage({
        id: 'subitems.year.required',
        defaultMessage: 'Enter a year.',
      })
    case 'year.invalid':
      return intl.formatMessage(
        {
          id: 'subitems.year.invalid',
          defaultMessage: 'Enter a year from {min} to {max}.',
        },
        { min: YEAR_MIN, max: YEAR_MAX },
      )
    default:
      // Such as a month that isn't a year and a month, which only a client other than
      // this form could send, or a code that this client doesn't know yet, from a newer
      // API.
      return intl.formatMessage({
        id: 'subitems.field.invalid',
        defaultMessage: 'Check this field.',
      })
  }
}

function isMonthOfTheYear(value: string): boolean {
  const month = Number(value)
  return Number.isInteger(month) && month >= 1 && month <= 12
}
