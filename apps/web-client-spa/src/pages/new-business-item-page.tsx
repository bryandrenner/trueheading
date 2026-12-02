import { Button, LinkButton } from '@bryandrenner/ui/components/button'
import { Checkbox } from '@bryandrenner/ui/components/checkbox'
import { DateTimeField } from '@bryandrenner/ui/components/date-time-field'
import { RadioGroup } from '@bryandrenner/ui/components/radio-group'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { getLocalTimeZone, now } from '@internationalized/date'
import { useQueryClient } from '@tanstack/react-query'
import { createLink, useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import {
  type BusinessItemField,
  type BusinessItemValues,
  CANONICAL_ID_MAX_LENGTH,
  EMPTY_VALUES,
  FIELDS,
  fieldErrorCodes,
  fieldErrorMessage,
  NAME_MAX_LENGTH,
  NOTES_MAX_LENGTH,
  TIERS,
  toRequest,
} from '../business-item-form.ts'
import { businessItemQueryKey } from '../business-item-query.ts'
import { attempt, type Problem, problemMessage } from '../problem.ts'
import { publicApi } from '../public-api.ts'

// So that following it stays in the SPA, and its `to` is checked against the routes.
const RouterLinkButton = createLink(LinkButton)

type Codes = Partial<Record<BusinessItemField, string>>

/**
 * Where a user adds a BusinessItem to their team. Each mistake shows by its field, from
 * the client's schema, as the user types, once they've changed or left the field, or
 * tried to save, and from the API's problem, for what only it can tell, such as a
 * canonical ID that another item has. A draft may leave every field but its canonical
 * ID empty, and clearing the draft flag shows each empty field that's then required.
 * Once saved, it shows the item.
 */
export function NewBusinessItemPage() {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const form = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState(EMPTY_VALUES)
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

  async function save() {
    setTriedToSave(true)
    setProblem(undefined)
    if (Object.keys(clientCodes).length > 0) {
      focusFirstInvalidField()
      return
    }

    setPending(true)
    const result = await attempt(() =>
      publicApi.POST('/business-items', { body: toRequest(values) }),
    )
    setPending(false)

    if (result.ok) {
      queryClient.setQueryData(
        businessItemQueryKey(result.data.canonicalId),
        result.data,
      )
      await navigate({
        to: '/items/$canonicalId',
        params: { canonicalId: result.data.canonicalId },
      })
      return
    }

    const codes = codesOf(result.problem)
    if (Object.keys(codes).length > 0) {
      setServerCodes(codes)
      focusFirstInvalidField()
    } else {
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

  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-medium">
        {intl.formatMessage({
          id: 'businessItems.new.heading',
          defaultMessage: 'Add an item',
        })}
      </h1>
      <Form
        ref={form}
        className="flex w-full max-w-md flex-col items-start gap-6"
        // The fields show their own errors, from the schema and the API, so the
        // browser's messages don't stand in.
        validationBehavior="aria"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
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
            defaultMessage: 'A whole number, which no other item of yours has.',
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
          <RouterLinkButton to="/" variant="outline">
            {intl.formatMessage({
              id: 'businessItems.new.cancel',
              defaultMessage: 'Cancel',
            })}
          </RouterLinkButton>
        </div>
      </Form>
    </main>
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
