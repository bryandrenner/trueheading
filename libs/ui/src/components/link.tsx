import type * as React from 'react'
import { cn } from 'cn'
import {
  Link as LinkPrimitive,
  type LinkProps as LinkPrimitiveProps,
} from 'react-aria-components'

/**
 * A text link, to another page, rather than a control that changes something, which is
 * a `Button`. A page's main action stays a `LinkButton`, even when it opens a page.
 * An icon at its start, such as `BackIcon`, sits beside its text, which names it.
 */
function Link({
  className,
  ...props
}: Omit<LinkPrimitiveProps, 'className'> &
  React.RefAttributes<HTMLAnchorElement> & {
    className?: string
  }) {
  return (
    <LinkPrimitive
      data-slot="link"
      className={cn(
        "inline-flex items-center gap-1 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  )
}

export { Link }
