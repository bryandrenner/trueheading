import * as React from 'react'
import { cn } from 'cn'
import {
  LabelContext,
  Label as LabelPrimitive,
  type LabelProps,
} from 'react-aria-components'

/** What marks a required field, to sighted users. */
const REQUIRED_MARK = '*'

// Inside a field that's required, such as a `TextField` with `isRequired`, it ends with a
// red asterisk. React Aria marks the field's `group/field` root `data-required`, so it
// follows the field as that changes. Only sighted users need the asterisk: it's hidden
// from assistive technology, which hears the field's `aria-required` instead, so it's not
// part of the field's name.
function Label({ className, htmlFor, slot, children, ...props }: LabelProps) {
  const label = (
    <LabelPrimitive
      data-slot="label"
      className={cn(
        'flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:opacity-50',
        className,
      )}
      {...props}
      htmlFor={htmlFor}
      slot={slot}
    >
      {children}
      <span
        aria-hidden="true"
        data-slot="label-required"
        className="-ms-1 hidden text-destructive group-data-required/field:inline"
      >
        {REQUIRED_MARK}
      </span>
    </LabelPrimitive>
  )

  if (htmlFor && slot === undefined) {
    return <LabelContext.Provider value={null}>{label}</LabelContext.Provider>
  }

  return label
}

export { Label, REQUIRED_MARK }
