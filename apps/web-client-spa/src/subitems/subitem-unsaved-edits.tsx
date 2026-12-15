import { useEffect, useId, useRef } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import {
  type EditableField,
  type SubitemValues,
  toMonth,
} from './subitem-form.ts'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'

/**
 * What a user entered, in each field they edited, before reloading a newer version of
 * the subitem, so that they can enter again what they still want. It takes the focus,
 * since the conflict's buttons, which had it, are gone.
 */
export function SubitemUnsavedEdits({
  values,
  fields,
}: {
  /** What the user tried to save, which passed the schema. */
  values: SubitemValues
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
          id: 'subitems.unsavedEdits.heading',
          defaultMessage: 'Your unsaved edits',
        })}
      </h2>
      <p className="text-sm">
        {intl.formatMessage({
          id: 'subitems.unsavedEdits.description',
          defaultMessage:
            'The form shows the newer version. Enter again what you still want, then save.',
        })}
      </p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        {fields.map((field) => (
          <div key={field} className="contents">
            <dt className="font-medium">{labelOf(intl, field)}</dt>
            <dd className="min-w-0 break-words">
              {valueOf(intl, values, field)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

// As the form labels each field, and the subitem's page its month.
function labelOf(intl: IntlShape, field: EditableField): string {
  switch (field) {
    case 'name':
      return intl.formatMessage(subitemMessages.name)
    case 'month':
      return intl.formatMessage(subitemMessages.month)
  }
}

// As the user entered it, with its month as the subitem's page shows one.
function valueOf(
  intl: IntlShape,
  values: SubitemValues,
  field: EditableField,
): string {
  switch (field) {
    case 'name':
      return values.name.trim()
    case 'month':
      return formatMonth(intl, toMonth(values))
  }
}
