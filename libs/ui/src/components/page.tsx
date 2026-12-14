import type * as React from 'react'
import { cn } from 'cn'

/**
 * A page's content, as its `<main>`: a column, centred in the space it's given. An
 * `AppShell` frames one, and a page that stands alone, such as the sign-in page, is one.
 *
 * @param width How wide the column may grow: `prose`, for text and forms, whose lines
 * stay short enough to read, or `wide`, for a table.
 */
function Page({
  width = 'prose',
  className,
  ...props
}: React.ComponentProps<'main'> & { width?: 'prose' | 'wide' }) {
  return (
    <main
      data-slot="page"
      className={cn(
        'mx-auto flex flex-col items-start gap-4 p-6',
        width === 'wide' ? 'max-w-5xl' : 'max-w-prose',
        className,
      )}
      {...props}
    />
  )
}

/**
 * The page's name, as its one `<h1>`. To move the focus to it, such as once it replaces a
 * form that was submitted, give it a `tabIndex` of -1, and a `ref`.
 */
function PageHeading({
  className,
  children,
  ...props
}: React.ComponentProps<'h1'>) {
  return (
    <h1
      data-slot="page-heading"
      className={cn('text-2xl font-medium', className)}
      {...props}
    >
      {children}
    </h1>
  )
}

export { Page, PageHeading }
