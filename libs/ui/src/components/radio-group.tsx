import { cn } from 'cn'
import {
  FieldError,
  RadioButton,
  RadioField,
  RadioGroup as RadioGroupPrimitive,
  type RadioGroupProps as RadioGroupPrimitiveProps,
  Text,
  type ValidationResult,
} from 'react-aria-components'
import { Label } from './label.tsx'

// Composes React Aria's `RadioGroup`, `RadioField`, and `RadioButton`, which tie the group's label, its
// options, its description, and its error together for assistive technology, and
// validate as React Aria's forms do, so that a `Form`'s `validationErrors` show on the
// group by its `name`. Each option's circle takes the registry's aria-vega
// `radio-group` classes, keyed to the option's state, as `checkbox` does.
function RadioGroup({
  label,
  description,
  errorMessage,
  options,
  className,
  ...props
}: Omit<RadioGroupPrimitiveProps, 'className' | 'children'> & {
  /** What's being chosen, which assistive technology announces as the group's name. */
  label: string
  /** The choices, each with the value it submits, and its label. */
  options: readonly { value: string; label: string }[]
  /** More about the choice, beneath the options. */
  description?: string
  /**
   * What's wrong. Without it, the group shows the browser's message, or the `Form`'s
   * `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  className?: string
}) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn('group/field flex flex-col gap-3', className)}
      {...props}
    >
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-x-6 gap-y-3 group-data-[orientation=vertical]/field:flex-col">
        {options.map((option) => (
          <RadioField
            key={option.value}
            value={option.value}
            data-slot="radio-group-item"
          >
            <RadioButton className="group/radio flex items-center gap-2 text-sm leading-none font-medium outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50">
              <span
                aria-hidden="true"
                className="grid size-4 shrink-0 place-content-center rounded-full border border-input shadow-xs transition-shadow group-data-focus-visible/radio:border-ring group-data-focus-visible/radio:ring-3 group-data-focus-visible/radio:ring-ring/50 group-data-invalid/radio:border-destructive group-data-invalid/radio:ring-3 group-data-invalid/radio:ring-destructive/20 group-data-selected/radio:border-primary group-data-selected/radio:bg-primary dark:bg-input/30 dark:group-data-invalid/radio:border-destructive/50 dark:group-data-invalid/radio:ring-destructive/40 dark:group-data-selected/radio:bg-primary"
              >
                <span className="hidden size-2 rounded-full bg-primary-foreground group-data-selected/radio:block" />
              </span>
              {option.label}
            </RadioButton>
          </RadioField>
        ))}
      </div>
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
    </RadioGroupPrimitive>
  )
}

export { RadioGroup }
