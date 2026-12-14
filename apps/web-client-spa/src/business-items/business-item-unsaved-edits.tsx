import { useEffect, useId, useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { BusinessItemValues, EditableField } from './business-item-form.ts'

/**
 * What a user entered, in each field they edited, before reloading a newer version of
 * the item, so that they can enter again what they still want. It takes the focus, since
 * the conflict's buttons, which had it, are gone.
 */
export function BusinessItemUnsavedEdits({
  values,
  fields,
}: {
  values: BusinessItemValues
  fields: readonly EditableField[]
}) {
  const intl = useIntl()
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <section
      aria-labelledby={headingId}
      className="flex w-full flex-col gap-3 rounded-md border p-4"
    >
      <h2
        ref={heading}
        id={headingId}
        tabIndex={-1}
        className="text-lg font-medium"
      >
        {intl.formatMessage({
          id: 'businessItems.unsavedEdits.heading',
          defaultMessage: 'Your unsaved edits',
        })}
      </h2>
      <p className="text-sm">
        {intl.formatMessage({
          id: 'businessItems.unsavedEdits.description',
          defaultMessage:
            'The form shows the newer version. Enter again what you still want, then save.',
        })}
      </p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        {fields.map((field) => (
          <div key={field} className="contents">
            <dt className="font-medium">{labelOf(intl, field)}</dt>
            <dd className="min-w-0 break-words whitespace-pre-line">
              {valueOf(intl, values, field)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

// As the form labels each field.
function labelOf(intl: IntlShape, field: EditableField): string {
  switch (field) {
    case 'draft':
      return intl.formatMessage({
        id: 'businessItems.unsavedEdits.draft',
        defaultMessage: 'Draft',
      })
    case 'name':
      return intl.formatMessage({
        id: 'businessItems.name.label',
        defaultMessage: 'Name',
      })
    case 'start':
      return intl.formatMessage({
        id: 'businessItems.start.label',
        defaultMessage: 'Start',
      })
    case 'end':
      return intl.formatMessage({
        id: 'businessItems.end.label',
        defaultMessage: 'End',
      })
    case 'measure':
      return intl.formatMessage({
        id: 'businessItems.measure.label',
        defaultMessage: 'Measure',
      })
    case 'rank':
      return intl.formatMessage({
        id: 'businessItems.rank.label',
        defaultMessage: 'Rank',
      })
    case 'tier':
      return intl.formatMessage({
        id: 'businessItems.tier.label',
        defaultMessage: 'Tier',
      })
    case 'notes':
      return intl.formatMessage({
        id: 'businessItems.notes.term',
        defaultMessage: 'Notes',
      })
  }
}

// As the user entered it, with a time as the item's page shows one.
function valueOf(
  intl: IntlShape,
  values: BusinessItemValues,
  field: EditableField,
): string {
  const value = values[field]
  if (typeof value === 'boolean') {
    return value
      ? intl.formatMessage({
          id: 'businessItems.unsavedEdits.yes',
          defaultMessage: 'Yes',
        })
      : intl.formatMessage({
          id: 'businessItems.unsavedEdits.no',
          defaultMessage: 'No',
        })
  }
  if (value === null || (typeof value === 'string' && value.trim() === '')) {
    return intl.formatMessage({
      id: 'businessItems.unsavedEdits.empty',
      defaultMessage: 'Empty',
    })
  }
  return typeof value === 'string'
    ? value.trim()
    : intl.formatDate(value.toDate(), {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
}
