import { Checkbox } from '@workspace/ui/components/checkbox'
import { RequiredFieldsNote } from '@workspace/ui/components/required-fields-note'
import { Select } from '@workspace/ui/components/select'
import { TextField } from '@workspace/ui/components/text-field'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import { ApiForm, FormButton, showMistakes } from '../api-form.tsx'
import type { Problem } from '../api/problem.ts'
import { formMessages } from '../form-messages.ts'
import { UnsavedEditsGuard } from '../unsaved-edits-guard.tsx'
import {
  CANONICAL_ID_MAX_LENGTH,
  FIELDS,
  fieldErrorCodes,
  fieldErrorMessage,
  hasEdits,
  isRequired,
  NAME_MAX_LENGTH,
  type SubitemField,
  type SubitemValues,
} from './subitem-form.ts'
import { subitemMessages } from './subitem-messages.ts'
import { monthsOfTheYear } from './subitem-month.ts'
import { subitemProblemMessage } from './subitem-problem.ts'

/**
 * Where a user fills in a subitem, to add it or to change it. Each field shows its
 * mistakes as an `ApiForm`'s do: those that the client's schema finds, and those that only
 * the API can, such as a month that another subitem of the business item has. Its month of
 * the year is chosen from a list, and its year is typed. A draft may leave every field
 * empty, and clearing the draft flag shows each empty field that's then required. While
 * the user has edits, leaving the page asks first, so a navigation that the caller starts
 * while it's shown, such as after a save, passes the router's `ignoreBlocker`.
 */
export function SubitemForm({
  initialValues,
  isCanonicalIdEditable,
  isPending,
  problem,
  onSave,
  notice,
  cancel,
}: {
  initialValues: SubitemValues
  /**
   * Whether its canonical ID is asked for, as it is while it's added, or while it's a
   * draft, though not once it's finished, when it can't be changed.
   */
  isCanonicalIdEditable: boolean
  /** Whether what the user entered is being saved. */
  isPending: boolean
  /** What the last save was refused with, unless the caller shows it itself. */
  problem: Problem | undefined
  /** Saves what the user entered, which has no mistake that the schema finds. */
  onSave: (values: SubitemValues) => void
  /** What the caller shows above the buttons, such as how it handles a refusal. */
  notice?: ReactNode
  /** What leaves the form, beside what saves it. */
  cancel: ReactNode
}) {
  const intl = useIntl()
  const form = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState(initialValues)
  const codes = fieldErrorCodes(values)
  const refused = useMemo(() => refusedFields(intl, problem), [intl, problem])
  const months = useMemo(() => monthsOfTheYear(intl), [intl])

  // Each field's mistakes, for a `ui` field.
  function validation(field: SubitemField) {
    const code = codes[field]
    return {
      name: field,
      validate: () =>
        code === undefined ? null : fieldErrorMessage(intl, field, code),
    }
  }

  function set<K extends keyof SubitemValues>(
    field: K,
    value: SubitemValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  return (
    <ApiForm
      formRef={form}
      className="flex w-full max-w-md flex-col items-start gap-6"
      validationErrors={refused}
      onSubmit={() => {
        onSave(values)
      }}
    >
      <UnsavedEditsGuard hasEdits={hasEdits(values, initialValues)} />
      <Checkbox
        name="draft"
        isSelected={values.draft}
        onChange={(isDraft) => {
          set('draft', isDraft)
          // Which the draft flag decides whether to require.
          showMistakes(form, FIELDS)
        }}
        label={intl.formatMessage({
          id: 'subitems.draft.label',
          defaultMessage: 'Save as a draft',
        })}
        description={intl.formatMessage({
          id: 'subitems.draft.description',
          defaultMessage:
            'A draft can leave any field empty, or share its canonical ID or month with another subitem, to finish later.',
        })}
      />
      {/* What the asterisks mean, while any field has one, as a draft's month and year
          do once either is entered. Below the draft flag, so that it doesn't move as
          it's shown or hidden. */}
      {FIELDS.some((field) => isRequired(values, field)) ? (
        <RequiredFieldsNote
          label={intl.formatMessage(formMessages.requiredFields)}
        />
      ) : null}
      {isCanonicalIdEditable ? (
        <TextField
          {...validation('canonicalId')}
          value={values.canonicalId}
          onChange={(value) => {
            set('canonicalId', value)
          }}
          isRequired={isRequired(values, 'canonicalId')}
          maxLength={CANONICAL_ID_MAX_LENGTH}
          autoComplete="off"
          label={intl.formatMessage(subitemMessages.canonicalId)}
          description={intl.formatMessage({
            id: 'subitems.canonicalId.description',
            defaultMessage:
              'What your team calls it, such as march-delivery, which no other finished subitem of this business item has. It can’t be changed once the subitem is finished.',
          })}
        />
      ) : null}
      <TextField
        {...validation('name')}
        value={values.name}
        onChange={(value) => {
          set('name', value)
        }}
        isRequired={isRequired(values, 'name')}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="off"
        label={intl.formatMessage(subitemMessages.name)}
      />
      {/* Side by side, as a date is written, though each is a field of its own. */}
      <div className="flex w-full flex-wrap items-start gap-3 *:min-w-36 *:flex-1">
        <Select
          {...validation('month')}
          value={values.month === '' ? null : values.month}
          onChange={(key) => {
            set('month', key === null ? '' : String(key))
          }}
          isRequired={isRequired(values, 'month')}
          // React Aria doesn't ask `validate` about an empty select, which is the browser's
          // to require, in words of its own.
          errorMessage={({ validationDetails, validationErrors }) =>
            validationDetails.valueMissing
              ? fieldErrorMessage(intl, 'month', 'required')
              : validationErrors.join(' ')
          }
          options={months}
          placeholder={intl.formatMessage({
            id: 'subitems.month.placeholder',
            defaultMessage: 'Choose a month',
          })}
          label={intl.formatMessage(subitemMessages.month)}
          description={intl.formatMessage({
            id: 'subitems.month.description',
            defaultMessage:
              'No other finished subitem of this business item has its month and year.',
          })}
        />
        <TextField
          {...validation('year')}
          value={values.year}
          onChange={(value) => {
            set('year', value)
          }}
          isRequired={isRequired(values, 'year')}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          label={intl.formatMessage(subitemMessages.year)}
        />
      </div>
      {notice}
      {problem === undefined || Object.keys(refused).length > 0 ? null : (
        <p role="alert" className="text-sm text-destructive">
          {subitemProblemMessage(intl, problem)}
        </p>
      )}
      <div className="flex gap-3">
        <FormButton type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'subitems.new.save',
            defaultMessage: 'Save',
          })}
        </FormButton>
        {cancel}
      </div>
    </ApiForm>
  )
}

// What the API refused, by field, in the user's language, for the fields this form has.
function refusedFields(
  intl: IntlShape,
  problem: Problem | undefined,
): Record<string, string> {
  const messages: Record<string, string> = {}
  for (const field of FIELDS) {
    if (problem?.errors?.[field] !== undefined) {
      const code = problem.errorCodes?.[field]?.[0] ?? 'invalid'
      messages[field] = fieldErrorMessage(intl, field, code)
    }
  }
  return messages
}
