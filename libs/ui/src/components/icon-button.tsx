import type * as React from 'react'
import { Button } from './button.tsx'

type ButtonProps = React.ComponentProps<typeof Button>

/**
 * A button that shows only an icon, such as the app shell's navigation toggle. Its type
 * requires the `aria-label` that names it for assistive technology, since it has no text
 * to name it, and its icon should be one of `icons.tsx`'s standalone ones.
 */
function IconButton({
  variant = 'ghost',
  size = 'icon',
  ...props
}: Omit<ButtonProps, 'aria-label' | 'size'> & {
  'aria-label': string
  size?: 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg'
}) {
  return <Button variant={variant} size={size} {...props} />
}

export { IconButton }
