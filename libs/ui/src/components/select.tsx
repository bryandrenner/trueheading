import { cn } from 'cn'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import {
  Button,
  FieldError,
  ListBox,
  ListBoxItem,
  Popover,
  Select as SelectPrimitive,
  type SelectProps as SelectPrimitiveProps,
  SelectValue,
  Text,
  type ValidationResult,
} from 'react-aria-components'
import { Label } from './label.tsx'

// The registry's aria-vega `select` is a kit of parts, whose icons its own site supplies.
// This composes React Aria's `Select`, `ListBox`, and `Popover` with the registry's classes
// into one field, as `radio-group` composes its parts, which ties the label, the button,
// the options, the description, and the error together for assistive technology, and
// validates as React Aria's forms do, so that a `Form`'s `validationErrors` show on the
// field by its `name`.
function Select({
  label,
  description,
  errorMessage,
  options,
  placeholder,
  className,
  ...props
}: Omit<
  SelectPrimitiveProps<object>,
  'className' | 'children' | 'placeholder' | 'selectionMode'
> & {
  /** What's being chosen, which assistive technology announces as the field's name. */
  label: string
  /** The choices, each with the value it submits, and its label. */
  options: readonly { value: string; label: string }[]
  /** What the button says while nothing is chosen. */
  placeholder?: string
  /** More about the choice, beneath the field. */
  description?: string
  /**
   * What's wrong. Without it, the field shows the browser's message, or the `Form`'s
   * `validationErrors` for its `name`.
   */
  errorMessage?: string | ((validation: ValidationResult) => string)
  className?: string
}) {
  const placeholderProps = placeholder === undefined ? {} : { placeholder }

  return (
    <SelectPrimitive
      data-slot="select"
      className={cn('group/field flex w-full flex-col gap-3', className)}
      {...placeholderProps}
      {...props}
    >
      <Label>{label}</Label>
      <Button
        data-slot="select-trigger"
        className="flex h-9 w-full items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 group-data-invalid/field:border-destructive group-data-invalid/field:ring-3 group-data-invalid/field:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50 dark:group-data-invalid/field:border-destructive/50 dark:group-data-invalid/field:ring-destructive/40"
      >
        <SelectValue
          data-slot="select-value"
          className="line-clamp-1 flex flex-1 items-center text-left data-placeholder:text-muted-foreground"
        />
        <ChevronDownIcon
          aria-hidden="true"
          className="pointer-events-none size-4 shrink-0 text-muted-foreground"
        />
      </Button>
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
      <Popover
        data-slot="select-content"
        placement="bottom start"
        offset={4}
        className="relative isolate z-50 w-(--trigger-width) min-w-36 origin-(--trigger-anchor-point) overflow-hidden rounded-md bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95 data-[placement=bottom]:slide-in-from-top-2 data-[placement=top]:slide-in-from-bottom-2"
      >
        <ListBox
          data-slot="select-list"
          className="max-h-[inherit] overflow-x-hidden overflow-y-auto p-1 outline-hidden"
        >
          {options.map((option) => (
            <ListBoxItem
              key={option.value}
              id={option.value}
              textValue={option.label}
              data-slot="select-item"
              className="relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-focused:bg-accent data-focused:text-accent-foreground"
            >
              {({ isSelected }) => (
                <>
                  <span className="flex flex-1 whitespace-nowrap">
                    {option.label}
                  </span>
                  <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
                    {isSelected ? (
                      <CheckIcon aria-hidden="true" className="size-4" />
                    ) : null}
                  </span>
                </>
              )}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </SelectPrimitive>
  )
}

export { Select }
