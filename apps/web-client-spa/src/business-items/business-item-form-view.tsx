import { Button } from '@bryandrenner/ui/components/button'
import { Checkbox } from '@bryandrenner/ui/components/checkbox'
import { DateTimeField } from '@bryandrenner/ui/components/date-time-field'
import { RadioGroup } from '@bryandrenner/ui/components/radio-group'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { getLocalTimeZone, now } from '@internationalized/date'
import {
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import { type Problem, problemMessage, type Result } from '../api/problem.ts'
import { UnsavedEditsGuard } from '../unsaved-edits-guard.tsx'
import type { BusinessItem } from './business-item.ts'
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

type Codes = Partial<Record<BusinessItemField, string>>

type Save = (values: BusinessItemValues) => Promise<Result<BusinessItem>>

/** What a caller can do with the form, beside what the user does. */
export interface BusinessItemFormHandle {
  /**
   * Saves what the user entered through `save`, rather than the form's own, as pressing
   * Save does, showing what it's refused with by each field.
   */
  saveWith: (save: Save) => void
}

/**
 * Where a user fills in a BusinessItem, to add it or to change it. Each mistake shows by
 * its field, from the client's schema, as the user types, once they've changed or left
 * the field, or tried to save, and from the API's problem, for what only it can tell, such
 * as a rank that another item has. A draft may leave every field but its canonical ID
 * empty, and clearing the draft flag shows each empty field that's then required.
 * A refusal that isn't any field's is offered to `onRefused` first, such as a conflict,
 * which the caller shows in `notice`. While the user has edits, leaving the page asks
 * first, so a navigation that the caller starts while it's shown, such as after a save,
 * passes the router's `ignoreBlocker`.
 */
export function BusinessItemForm({
  initialValues,
  isNew,
  save,
  onSaved,
  onRefused,
  notice,
  cancel,
  ref,
}: {
  initialValues: BusinessItemValues
  /** Whether it's being added, when its canonical ID, which can't be changed, is asked for. */
  isNew: boolean
  save: Save
  onSaved: (item: BusinessItem) => void
  /**
   * Handles a refusal that isn't any field's, saying whether it did, so that the form
   * doesn't show it too. The form stays pending until it says.
   */
  onRefused?: (problem: Problem, values: BusinessItemValues) => Promise<boolean>
  /** What the caller shows above the buttons, such as how it handled a refusal. */
  notice?: ReactNode
  /** What leaves the form, beside what saves it. */
  cancel: ReactNode
  ref?: Ref<BusinessItemFormHandle>
}) {
  const intl = useIntl()
  const form = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState(initialValues)
  const [touched, setTouched] = useState<ReadonlySet<BusinessItemField>>(
    new Set(),
  )
  const [hasTriedToSave, setTriedToSave] = useState(false)
  const [serverCodes, setServerCodes] = useState<Codes>({})
  const [problem, setProblem] = useState<Problem>()
  const [isPending, setPending] = useState(false)

  const clientCodes = fieldErrorCodes(values)

  function errorOf(field: BusinessItemField): string | undefined {
    const code =
      serverCodes[field] ??
      (hasTriedToSave || touched.has(field) ? clientCodes[field] : undefined)
    return code === undefined ? undefined : fieldErrorMessage(intl, field, code)
  }

  // Each field's value, how it changes, and its error, for a `ui` field.
  function bind<K extends BusinessItemField>(field: K) {
    const error = errorOf(field)
    return {
      name: field,
      value: values[field],
      onChange: (value: BusinessItemValues[K]) => {
        setValues((current) => ({ ...current, [field]: value }))
        setTouched((current) => new Set(current).add(field))
        // The API's error was about what the user is now changing.
        setServerCodes((current) =>
          Object.fromEntries(
            Object.entries(current).filter(([key]) => key !== field),
          ),
        )
      },
      onBlur: () => {
        setTouched((current) => new Set(current).add(field))
      },
      isInvalid: error !== undefined,
      ...(error === undefined ? {} : { errorMessage: error }),
    }
  }

  // Clearing it asks for every rule, so each field shows what's wrong with it at once.
  function setDraft(draft: boolean) {
    setValues((current) => ({ ...current, draft }))
    setServerCodes({})
    if (!draft) {
      setTouched(new Set(FIELDS))
    }
  }

  async function trySave(saveValues: Save = save) {
    setTriedToSave(true)
    setProblem(undefined)
    if (Object.keys(clientCodes).length > 0) {
      focusFirstInvalidField()
      return
    }

    setPending(true)
    const result = await saveValues(values)

    if (result.ok) {
      setPending(false)
      onSaved(result.data)
      return
    }

    const codes = codesOf(result.problem)
    if (Object.keys(codes).length > 0) {
      setPending(false)
      setServerCodes(codes)
      focusFirstInvalidField()
      return
    }

    const isHandled = (await onRefused?.(result.problem, values)) ?? false
    setPending(false)
    if (!isHandled) {
      setProblem(result.problem)
    }
  }

  // Once React has shown the errors, so that the user hears the first.
  function focusFirstInvalidField() {
    requestAnimationFrame(() => {
      const invalid = form.current?.querySelector('[aria-invalid="true"]')
      const target =
        invalid?.matches('input, textarea, [tabindex]') === true
          ? invalid
          : invalid?.querySelector('input, [tabindex="0"]')
      if (target instanceof HTMLElement) {
        target.focus()
      }
    })
  }

  useImperativeHandle(ref, () => ({
    saveWith: (other) => {
      void trySave(other)
    },
  }))

  return (
    <Form
      ref={form}
      className="flex w-full max-w-md flex-col items-start gap-6"
      // The fields show their own errors, from the schema and the API, so the
      // browser's messages don't stand in.
      validationBehavior="aria"
      onSubmit={(event) => {
        event.preventDefault()
        void trySave()
      }}
    >
      <UnsavedEditsGuard hasEdits={hasEdits(values, initialValues)} />
      <Checkbox
        name="draft"
        isSelected={values.draft}
        onChange={setDraft}
        label={intl.formatMessage({
          id: 'businessItems.draft.label',
          defaultMessage: 'Save as a draft',
        })}
        description={intl.formatMessage({
          id: 'businessItems.draft.description',
          defaultMessage:
            'A draft can leave every field but the canonical ID empty, to finish later.',
        })}
      />
      {isNew ? (
        <TextField
          {...bind('canonicalId')}
          isRequired
          maxLength={CANONICAL_ID_MAX_LENGTH}
          autoComplete="off"
          label={intl.formatMessage({
            id: 'businessItems.canonicalId.label',
            defaultMessage: 'Canonical ID',
          })}
          description={intl.formatMessage({
            id: 'businessItems.canonicalId.description',
            defaultMessage:
              'What your team calls it, such as widget-1. It can’t be changed once saved.',
          })}
        />
      ) : null}
      <TextField
        {...bind('name')}
        isRequired={!values.draft}
        maxLength={NAME_MAX_LENGTH}
        autoComplete="off"
        label={intl.formatMessage({
          id: 'businessItems.name.label',
          defaultMessage: 'Name',
        })}
      />
      <DateTimeField
        {...bind('start')}
        isRequired={!values.draft}
        granularity="minute"
        placeholderValue={now(getLocalTimeZone()).set({
          second: 0,
          millisecond: 0,
        })}
        label={intl.formatMessage({
          id: 'businessItems.start.label',
          defaultMessage: 'Start',
        })}
      />
      <DateTimeField
        {...bind('end')}
        isRequired={!values.draft}
        granularity="minute"
        placeholderValue={
          values.start ??
          now(getLocalTimeZone()).set({ second: 0, millisecond: 0 })
        }
        label={intl.formatMessage({
          id: 'businessItems.end.label',
          defaultMessage: 'End',
        })}
      />
      <TextField
        {...bind('measure')}
        isRequired={!values.draft}
        inputMode="decimal"
        autoComplete="off"
        label={intl.formatMessage({
          id: 'businessItems.measure.label',
          defaultMessage: 'Measure',
        })}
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
        label={intl.formatMessage({
          id: 'businessItems.rank.label',
          defaultMessage: 'Rank',
        })}
        description={intl.formatMessage({
          id: 'businessItems.rank.description',
          defaultMessage:
            'A whole number, which no other business item of yours has.',
        })}
      />
      <RadioGroup
        {...bind('tier')}
        isRequired={!values.draft}
        orientation="horizontal"
        options={TIERS.map((tier) => ({ value: tier, label: tier }))}
        label={intl.formatMessage({
          id: 'businessItems.tier.label',
          defaultMessage: 'Tier',
        })}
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
      {problem === undefined ? null : (
        <p role="alert" className="text-sm text-destructive">
          {problemMessage(intl, problem)}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'businessItems.new.save',
            defaultMessage: 'Save',
          })}
        </Button>
        {cancel}
      </div>
    </Form>
  )
}

// The API's error codes, by field, for the fields this page has.
function codesOf(problem: Problem): Codes {
  const codes: Codes = {}
  for (const field of FIELDS) {
    if (problem.errors?.[field] !== undefined) {
      codes[field] = problem.errorCodes?.[field]?.[0] ?? 'invalid'
    }
  }
  return codes
}
