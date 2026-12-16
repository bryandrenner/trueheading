import { Checkbox } from '@workspace/ui/components/checkbox'
import { DateTimeField } from '@workspace/ui/components/date-time-field'
import { RadioGroup } from '@workspace/ui/components/radio-group'
import { RequiredFieldsNote } from '@workspace/ui/components/required-fields-note'
import { TextField } from '@workspace/ui/components/text-field'
import { getLocalTimeZone, now } from '@internationalized/date'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import type { ValidationResult } from 'react-aria-components'
import { type IntlShape, useIntl } from 'react-intl'
import { ApiForm, FormButton, showMistakes } from '../api-form.tsx'
import type { Problem } from '../api/problem.ts'
import { formMessages } from '../form-messages.ts'
import { UnsavedEditsGuard } from '../unsaved-edits-guard.tsx'
import {
  type BusinessItemField,
  type BusinessItemValues,
  CANONICAL_ID_MAX_LENGTH,
  FIELDS,
  fieldErrorCodes,
  fieldErrorMessage,
  hasEdits,
  NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  TIERS,
} from './business-item-form.ts'
import { businessItemMessages } from './business-item-messages.ts'
import { businessItemProblemMessage } from './business-item-problem.ts'

/**
 * Where a user fills in a BusinessItem, to add it or to change it. Each field shows its
 * mistakes as an `ApiForm`'s do: those that the client's schema finds, and those that only
 * the API can, such as a rank that another finished item has. A draft may leave every
 * field empty, and clearing the draft flag shows each empty field that's then required. While the user has edits, leaving the page asks first, so a navigation that
 * the caller starts while it's shown, such as after a save, passes the router's
 * `ignoreBlocker`.
 */
export function BusinessItemForm({
  initialValues,
  isCanonicalIdEditable,
  isPending,
  problem,
  onSave,
  notice,
  cancel,
}: {
  initialValues: BusinessItemValues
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
  onSave: (values: BusinessItemValues) => void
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

  // Each field's value, how it changes, and its mistakes, for a `ui` field.
  function bind<K extends BusinessItemField>(field: K) {
    const code = codes[field]
    return {
      name: field,
      value: values[field],
      onChange: (value: BusinessItemValues[K]) => {
        setValues((current) => ({ ...current, [field]: value }))
      },
      validate: () =>
        code === undefined ? null : fieldErrorMessage(intl, field, code),
      // React Aria doesn't ask `validate` about an empty date, which is the browser's to
      // require, in words of its own.
      errorMessage: ({
        validationDetails,
        validationErrors,
      }: ValidationResult) =>
        validationDetails.valueMissing
          ? fieldErrorMessage(intl, field, 'required')
          : validationErrors.join(' '),
    }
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
          setValues((current) => ({ ...current, draft: isDraft }))
          // Which the draft flag decides whether to require.
          showMistakes(form, FIELDS)
        }}
        label={intl.formatMessage({
          id: 'businessItems.draft.label',
          defaultMessage: 'Save as a draft',
        })}
        description={intl.formatMessage({
          id: 'businessItems.draft.description',
          defaultMessage:
            'A draft can leave any field empty, or share its canonical ID or rank with another item, to finish later.',
        })}
      />
      {/* What the asterisks mean, unless it's a draft, which requires nothing. Below
          the draft flag, so that it doesn't move as it's shown or hidden. */}
      {values.draft ? null : (
        <RequiredFieldsNote
          label={intl.formatMessage(formMessages.requiredFields)}
        />
      )}
      {isCanonicalIdEditable ? (
        <TextField
          {...bind('canonicalId')}
          isRequired={!values.draft}
          maxLength={CANONICAL_ID_MAX_LENGTH}
          autoComplete="off"
          label={intl.formatMessage(businessItemMessages.canonicalId)}
          description={intl.formatMessage({
            id: 'businessItems.canonicalId.description',
            defaultMessage:
              'What your team calls it, such as widget-1. It can’t be changed once the item is finished.',
          })}
        />
      ) : null}
      <TextField
        {...bind('name')}
        isRequired={!values.draft}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="off"
        label={intl.formatMessage(businessItemMessages.name)}
      />
      <DateTimeField
        {...bind('start')}
        onBlur={() => {
          // Which may be before the start now, or no longer.
          if (values.end !== null) {
            showMistakes(form, ['end'])
          }
        }}
        isRequired={!values.draft}
        granularity="minute"
        placeholderValue={now(getLocalTimeZone()).set({
          second: 0,
          millisecond: 0,
        })}
        label={intl.formatMessage(businessItemMessages.start)}
      />
      <DateTimeField
        {...bind('end')}
        isRequired={!values.draft}
        granularity="minute"
        placeholderValue={
          values.start ??
          now(getLocalTimeZone()).set({ second: 0, millisecond: 0 })
        }
        label={intl.formatMessage(businessItemMessages.end)}
      />
      <TextField
        {...bind('measure')}
        isRequired={!values.draft}
        inputMode="decimal"
        autoComplete="off"
        label={intl.formatMessage(businessItemMessages.measure)}
        description={intl.formatMessage({
          id: 'businessItems.measure.description',
          defaultMessage: 'A number, such as 12.5.',
        })}
      />
      <TextField
        {...bind('rank')}
        isRequired={!values.draft}
        inputMode="numeric"
        autoComplete="off"
        label={intl.formatMessage(businessItemMessages.rank)}
        description={intl.formatMessage({
          id: 'businessItems.rank.description',
          defaultMessage:
            'A whole number, which no other finished business item of yours has.',
        })}
      />
      <RadioGroup
        {...bind('tier')}
        isRequired={!values.draft}
        orientation="horizontal"
        options={TIERS.map((tier) => ({ value: tier, label: tier }))}
        label={intl.formatMessage(businessItemMessages.tier)}
      />
      <TextField
        {...bind('notes')}
        multiline
        maxLength={NOTES_MAX_LENGTH}
        label={intl.formatMessage({
          id: 'businessItems.notes.label',
          defaultMessage: 'Notes (optional)',
        })}
      />
      {notice}
      {problem === undefined || Object.keys(refused).length > 0 ? null : (
        <p role="alert" className="text-sm text-destructive">
          {businessItemProblemMessage(intl, problem)}
        </p>
      )}
      <div className="flex gap-3">
        <FormButton type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'businessItems.new.save',
            defaultMessage: 'Save',
          })}
        </FormButton>
        {cancel}
      </div>
    </ApiForm>
  )
}

// What the API refused, by field, in the user's language, for the fields this page has.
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
