import type { ReactNode } from 'react'

/**
 * An item's page heading, such as its name and draft badge, at the start of the line, and
 * the page's buttons for it at the end. The buttons wrap below the heading when the line
 * is too narrow for both, such as on a phone.
 */
export function ItemHeadingRow({
  actions,
  children,
}: {
  /** The page's buttons for the item, if it has any. */
  actions: ReactNode
  /** The heading, and what's shown beside it. */
  children: ReactNode
}) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">{children}</div>
      {actions === undefined || actions === null ? null : (
        <div className="flex flex-wrap gap-3">{actions}</div>
      )}
    </div>
  )
}
