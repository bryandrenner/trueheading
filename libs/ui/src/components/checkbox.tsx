import { cn } from 'cn'
import {
  CheckboxButton,
  CheckboxField,
  type CheckboxFieldProps,
  FieldError,
  Text,
  type ValidationResult,
} from 'react-aria-components'

// The registry's aria-vega checkbox styles React Aria's deprecated `Checkbox`, whose
// label is also its box, so a label's text overflows the box, and it draws its tick
// with `lucide-react`, which `ui` doesn't depend on. This composes React Aria's
// `CheckboxField` and `CheckboxButton`, which tie the box, its label, its description,
// and its error together for assistive technology, and validate as React Aria's forms
// do, so that a `Form`'s `validationErrors` show on the field by its `name`. The box's
// classes are the registry's, keyed to the button's state.
function Checkbox({
  label,
  description,
  errorMessage,
  className,
  ...props
}: Omit<CheckboxFieldProps, 'className' | 'children'> & {
  /** What checking it means, which assistive technology announces as its name. */
  label: string
  /** More about what checking it means, beneath it. */
  description?: string
  /**
   * What's wrong. Without it, the field shows the browser's message, or the `Form`'s
   * `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  className?: string
}) {
  return (
    <CheckboxField
      data-slot="checkbox-field"
      className={cn('group/field flex flex-col gap-2', className)}
      {...props}
    >
      <CheckboxButton
        data-slot="checkbox"
        className="group/checkbox flex items-start gap-2 text-sm leading-snug outline-none data-disabled:cursor-not-allowed data-disabled:opacity-50"
      >
        {({ isSelected }) => (
          <>
            <span
              data-slot="checkbox-indicator"
              aria-hidden="true"
              className="mt-px grid size-4 shrink-0 place-content-center rounded-[4px] border border-input text-current shadow-xs transition-shadow group-data-focus-visible/checkbox:border-ring group-data-focus-visible/checkbox:ring-3 group-data-focus-visible/checkbox:ring-ring/50 group-data-invalid/checkbox:border-destructive group-data-invalid/checkbox:ring-3 group-data-invalid/checkbox:ring-destructive/20 group-data-selected/checkbox:border-primary group-data-selected/checkbox:bg-primary group-data-selected/checkbox:text-primary-foreground dark:bg-input/30 dark:group-data-invalid/checkbox:border-destructive/50 dark:group-data-invalid/checkbox:ring-destructive/40 dark:group-data-selected/checkbox:bg-primary [&>svg]:size-3.5"
            >
              {isSelected ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : null}
            </span>
            <span className="font-medium">{label}</span>
          </>
        )}
      </CheckboxButton>
      {description === undefined ? null : (
        <Text
          slot="description"
          className="ps-6 text-sm leading-normal text-muted-foreground"
        >
          {description}
        </Text>
      )}
      <FieldError className="ps-6 text-sm text-destructive">
        {errorMessage}
      </FieldError>
    </CheckboxField>
  )
}

export { Checkbox }
