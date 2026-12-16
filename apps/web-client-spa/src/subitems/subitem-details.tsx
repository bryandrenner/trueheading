import { Page, PageHeading } from '@workspace/ui/components/page'
import type { ReactNode, Ref } from 'react'
import { useIntl } from 'react-intl'
import { ItemHeadingRow } from '../item-heading-row.tsx'
import type { Subitem } from './subitem.ts'
import { SubitemDraftBadge } from './subitem-draft-badge.tsx'
import { subitemLabel } from './subitem-label.ts'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'

// What each of a subitem's pages shows of it, whether it can be edited there, or is in
// the trash.

/**
 * The subitem's page heading: its name, or what names it, and whether it's a draft, with
 * what the page can do to it on the same line, at its end.
 */
export function SubitemHeading({
  subitem,
  actions,
  ref,
}: {
  subitem: Subitem
  /** The page's buttons for the subitem, such as Edit and Delete, if it has any. */
  actions?: ReactNode
  /** So that the page can focus it, once what had the focus is gone. */
  ref?: Ref<HTMLHeadingElement>
}) {
  const intl = useIntl()
  return (
    <ItemHeadingRow actions={actions}>
      <PageHeading ref={ref} tabIndex={-1}>
        {subitem.name ?? subitemLabel(intl, subitem)}
      </PageHeading>
      {subitem.draft ? <SubitemDraftBadge /> : null}
    </ItemHeadingRow>
  )
}

/**
 * Every field of the subitem, with its month in the user's locale, and who wrote it,
 * when, and on what device. Each field that a draft leaves out shows as not set.
 */
export function SubitemFields({ subitem }: { subitem: Subitem }) {
  const intl = useIntl()
  const notSet = intl.formatMessage(subitemMessages.notSet)
  const written = (at: string, device: string | null) => {
    const when = intl.formatDate(at, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    return device === null
      ? when
      : intl.formatMessage(
          { id: 'subitems.writtenOn', defaultMessage: '{when}, on {device}' },
          { when, device },
        )
  }

  return (
    <dl className="grid w-full grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
      <Detail term={intl.formatMessage(subitemMessages.canonicalId)}>
        {subitem.canonicalId ?? notSet}
      </Detail>
      <Detail term={intl.formatMessage(subitemMessages.month)}>
        {subitem.month === null ? notSet : formatMonth(intl, subitem.month)}
      </Detail>
      <Detail
        term={intl.formatMessage({
          id: 'subitems.created',
          defaultMessage: 'Added',
        })}
      >
        {written(subitem.createdAt, subitem.createdDevice)}
      </Detail>
      <Detail term={intl.formatMessage(subitemMessages.updated)}>
        {written(subitem.updatedAt, subitem.updatedDevice)}
      </Detail>
    </dl>
  )
}

/**
 * That the business item has no subitem at the address: none with the canonical ID, or,
 * without one, none with the ID.
 */
export function SubitemNotFound({
  backLink,
  canonicalId,
}: {
  backLink: ReactNode
  canonicalId?: string
}) {
  const intl = useIntl()
  return (
    <Page>
      {backLink}
      <PageHeading>
        {intl.formatMessage(subitemMessages.notFoundHeading)}
      </PageHeading>
      <p>
        {canonicalId === undefined
          ? intl.formatMessage({
              id: 'subitems.notFoundById',
              defaultMessage: 'This business item has no subitem with this ID.',
            })
          : intl.formatMessage(
              {
                id: 'subitems.notFound',
                defaultMessage:
                  'This business item has no subitem with the canonical ID {canonicalId}.',
              },
              { canonicalId },
            )}
      </p>
    </Page>
  )
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-medium">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
