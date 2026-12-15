import type * as React from 'react'
import { cn } from 'cn'
import {
  Tag as TagPrimitive,
  TagGroup as TagGroupPrimitive,
  type TagGroupProps as TagGroupPrimitiveProps,
  TagList,
  type TagProps as TagPrimitiveProps,
} from 'react-aria-components'
import { Button } from './button.tsx'
import { RemoveIcon } from './icons.tsx'

/**
 * A row of tags, such as the filters that a list applies, which the arrow keys move
 * through. With `onRemove`, each tag has a button that removes it, which React Aria
 * names "Remove", then the tag's text, and Delete or Backspace removes the focused tag,
 * and moves the focus to the next one. Its type requires the `aria-label` that names
 * the group.
 */
function TagGroup({
  children,
  className,
  ...props
}: Omit<TagGroupPrimitiveProps, 'aria-label' | 'children' | 'className'> & {
  'aria-label': string
  /** Its `Tag`s, each with an `id`, which `onRemove` gets. */
  children: React.ReactNode
  className?: string
}) {
  return (
    <TagGroupPrimitive
      data-slot="tag-group"
      className={cn(className)}
      {...props}
    >
      <TagList className="flex flex-wrap gap-2">{children}</TagList>
    </TagGroupPrimitive>
  )
}

/** A tag, whose text names it, with the button that removes it, if its group allows. */
function Tag({
  children,
  className,
  ...props
}: Omit<TagPrimitiveProps, 'children' | 'className' | 'textValue'> & {
  children: string
  className?: string
}) {
  return (
    <TagPrimitive
      data-slot="tag"
      textValue={children}
      className={cn(
        'inline-flex h-7 cursor-default items-center gap-1 rounded-md border border-border bg-secondary px-2 text-sm text-secondary-foreground outline-none data-allows-removing:pr-0.5 data-focus-visible:border-ring data-focus-visible:ring-3 data-focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    >
      {({ allowsRemoving }) => (
        <>
          {children}
          {allowsRemoving ? (
            <Button slot="remove" variant="ghost" size="icon-xs">
              <RemoveIcon />
            </Button>
          ) : null}
        </>
      )}
    </TagPrimitive>
  )
}

export { Tag, TagGroup }
