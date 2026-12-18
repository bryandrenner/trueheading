import { cn } from 'cn'
import { REQUIRED_MARK } from './label.tsx'

// Says what the red asterisk that `Label` ends a required field's label with means, above
// a form's fields. Like the asterisk, it's only for sighted users: assistive technology
// hears each field's `aria-required` instead.
function RequiredFieldsNote({
  label,
  className,
}: {
  /** What the asterisk means, such as "Required fields". */
  label: string
  className?: string
}) {
  return (
    <p
      aria-hidden="true"
      data-slot="required-fields-note"
      className={cn('text-sm text-muted-foreground', className)}
    >
      <span className="text-destructive">{REQUIRED_MARK}</span> {label}
    </p>
  )
}

export { RequiredFieldsNote }
