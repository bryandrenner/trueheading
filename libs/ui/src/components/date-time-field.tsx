import { cn } from 'cn'
import {
  DateField,
  type DateFieldProps,
  DateInput,
  DateSegment,
  type DateValue,
  FieldError,
  type KeyboardEvent,
  Text,
  type ValidationResult,
} from 'react-aria-components'
import { Label } from './label.tsx'

// The registry's aria-vega style has no date field of its own. This composes React
// Aria's `DateField`, whose segments, such as the month and the hour, each take typing
// and the arrow keys, in the order and the format of the user's locale, and validates
// as React Aria's forms do, so that a `Form`'s `validationErrors` show on the field by
// its `name`. Its input takes the registry's `input` classes, and its segments those
// of its `date-picker`. Enter submits its form, as in a text field.
function DateTimeField<T extends DateValue>({
  label,
  description,
  errorMessage,
  className,
  ...props
}: Omit<DateFieldProps<T>, 'className' | 'children'> & {
  /** What the date is, which assistive technology announces as the field's name. */
  label: string
  /** More about what to enter, beneath the field. */
  description?: string
  /**
   * What's wrong with the value. Without it, the field shows React Aria's message,
   * or the `Form`'s `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  className?: string
}) {
  return (
    <DateField
      data-slot="date-time-field"
      className={cn('group/field flex w-full flex-col gap-3', className)}
      {...props}
      onKeyDown={(event) => {
        props.onKeyDown?.(event)
        submitFormOnEnter(event)
      }}
    >
      <Label>{label}</Label>
      <DateInput className="flex h-9 w-full min-w-0 items-center rounded-md border border-input bg-transparent px-2.5 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-destructive data-invalid:ring-3 data-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:data-invalid:border-destructive/50 dark:data-invalid:ring-destructive/40">
        {(segment) => (
          <DateSegment
            segment={segment}
            className="rounded-sm px-0.5 tabular-nums caret-transparent outline-none type-literal:px-0 data-focused:bg-primary data-focused:text-primary-foreground data-placeholder:text-muted-foreground data-focused:data-placeholder:text-primary-foreground"
          />
        )}
      </DateInput>
      {description === undefined ? null : (
        <Text
          slot="description"
          className="text-sm leading-normal text-muted-foreground"
        >
          {description}
        </Text>
      )}
      <FieldError className="text-sm text-destructive">
        {errorMessage}
      </FieldError>
    </DateField>
  )
}

/**
 * Submits the field's form, as the browser does on Enter in a text field, which it
 * doesn't for React Aria's segments, since they aren't inputs. Like the browser, it
 * clicks the form's first submit button, so that `onSubmit` sees it as the submitter,
 * and does nothing if that button is disabled.
 */
function submitFormOnEnter(event: KeyboardEvent) {
  const { key, target } = event
  // The focused segment, which React Aria's type leaves untyped.
  const form = target instanceof Element ? target.closest('form') : null
  if (key !== 'Enter' || form === null) {
    return
  }
  event.preventDefault()
  const button = form.querySelector<HTMLElement>(
    'button:not([type]), button[type="submit"], input[type="submit"]',
  )
  if (button === null) {
    form.requestSubmit()
  } else {
    button.click()
  }
}

export { DateTimeField }
