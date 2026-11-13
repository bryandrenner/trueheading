import { cn } from 'cn'
import {
  FieldError,
  Text,
  TextField as TextFieldPrimitive,
  type TextFieldProps as TextFieldPrimitiveProps,
  type ValidationResult,
} from 'react-aria-components'
import { Input } from './input.tsx'
import { Label } from './label.tsx'

// The registry's aria-vega style has no text field of its own. This composes its
// `input` and `label` inside React Aria's `TextField`, which ties them together for
// assistive technology, and validates as React Aria's forms do, so that a `Form`'s
// `validationErrors`, such as from a problem's `errors`, show on the field by its
// `name`. Its classes are those of the registry's `field`.
function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  className,
  ...props
}: Omit<TextFieldPrimitiveProps, 'className' | 'children'> & {
  /** What the field is for, which assistive technology announces as its name. */
  label: string
  /** More about what to enter, beneath the field. */
  description?: string
  /**
   * What's wrong with the value. Without it, the field shows the browser's message,
   * or the `Form`'s `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  placeholder?: string
  className?: string
}) {
  return (
    <TextFieldPrimitive
      data-slot="text-field"
      className={cn('group/field flex w-full flex-col gap-3', className)}
      {...props}
    >
      <Label>{label}</Label>
      <Input {...(placeholder === undefined ? {} : { placeholder })} />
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
    </TextFieldPrimitive>
  )
}

export { TextField }
