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
import { Textarea } from './textarea.tsx'

// The registry's aria-vega style has no text field of its own. This composes its
// `input` and `label` inside React Aria's `TextField`, which ties them together for
// assistive technology, and validates as React Aria's forms do, so that a `Form`'s
// `validationErrors`, such as from a problem's `errors`, show on the field by its
// `name`. Its classes are those of the registry's `field`. A multiline field composes
// the registry's `textarea` the same way.
function TextField({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  multiline = false,
  className,
  ...props
}: Omit<TextFieldPrimitiveProps, 'className' | 'children'> & {
  /** What the field is for, which assistive technology announces as its name. */
  label: string
  /**
   * Whether the label is only for assistive technology, since something beside the
   * field already shows what it's for, such as a term in a description list.
   */
  isLabelHidden?: boolean
  /** More about what to enter, beneath the field. */
  description?: string
  /**
   * What's wrong with the value. Without it, the field shows the browser's message,
   * or the `Form`'s `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  placeholder?: string
  /** Whether it takes several lines, such as notes, rather than one. */
  multiline?: boolean
  className?: string
}) {
  const placeholderProps = placeholder === undefined ? {} : { placeholder }

  return (
    <TextFieldPrimitive
      data-slot="text-field"
      className={cn('group/field flex w-full flex-col gap-3', className)}
      {...props}
    >
      <Label className={isLabelHidden ? 'sr-only' : undefined}>{label}</Label>
      {multiline ? (
        <Textarea {...placeholderProps} />
      ) : (
        <Input {...placeholderProps} />
      )}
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
