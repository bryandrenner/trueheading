import { Button } from '@workspace/ui/components/button'
import { EditIcon } from '@workspace/ui/components/icons'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import type { Subitem } from './subitem.ts'
import { BackToBusinessItemLink } from './subitem-back-link.tsx'
import { SubitemEditor } from './subitem-editor.tsx'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'
import { subitemQueries } from './subitem-queries.ts'

/**
 * The page of the business item's subitem with the canonical ID, ignoring case, under
 * whichever of the item's addresses it's opened at, which the user edits in place, then
 * sees again, unless the item is in the trash. When the item isn't at the address, it
 * shows `absent`, as the item's own page does.
 */
export function SubitemPage({
  item,
  absent,
  canonicalId,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'> & {
  /** The subitem's canonical ID, as the address has it. */
  canonicalId: string
}) {
  return item === null ? (
    absent
  ) : (
    <SubitemAtCanonicalId
      // So that another subitem's page, at the same route, starts afresh, rather than
      // in this one's editor.
      key={canonicalId.toLowerCase()}
      businessItem={item}
      canonicalId={canonicalId}
    />
  )
}

/** How the user last changed the subitem on this page, if they have. */
type LastChange = 'saved' | 'cancelled'

/**
 * While the user edits the subitem, the editor stays, whatever is fetched meanwhile,
 * since it saves over only the version that editing started from, and says when that's no
 * longer the latest.
 */
function SubitemAtCanonicalId({
  businessItem,
  canonicalId,
}: {
  businessItem: BusinessItem
  canonicalId: string
}) {
  const { data: subitem, refetch } = useSuspenseQuery(
    subitemQueries.byCanonicalId(businessItem.id, canonicalId),
  )
  // The subitem as it was when editing started, rather than as it's fetched, so that
  // saving can't overwrite a newer version unknowingly, and nothing fetched takes the
  // form away.
  const [editing, setEditing] = useState<Subitem>()
  const [lastChange, setLastChange] = useState<LastChange>()

  if (editing !== undefined) {
    return (
      <SubitemEditor
        businessItem={businessItem}
        subitem={editing}
        onSaved={() => {
          setEditing(undefined)
          setLastChange('saved')
        }}
        onCancel={() => {
          setEditing(undefined)
          setLastChange('cancelled')
          // It may have changed elsewhere, such as when saving was refused.
          void refetch()
        }}
      />
    )
  }

  return (
    <Page>
      <BackToBusinessItemLink item={businessItem} />
      {subitem === null ? (
        <NotFound canonicalId={canonicalId} />
      ) : (
        <SubitemDetails
          subitem={subitem}
          lastChange={lastChange}
          // As a business item in the trash takes no new subitem, none of its subitems
          // is changed there.
          onEdit={
            businessItem.deletedAt === null
              ? () => {
                  setEditing(subitem)
                }
              : undefined
          }
        />
      )}
    </Page>
  )
}

function SubitemDetails({
  subitem,
  lastChange,
  onEdit,
}: {
  subitem: Subitem
  /** How the user last changed it, if they have, on this page. */
  lastChange: LastChange | undefined
  /** Edits it, unless it can't be changed. */
  onEdit: (() => void) | undefined
}) {
  const intl = useIntl()
  const heading = useRef<HTMLHeadingElement>(null)

  // Since the form, which had the focus, is gone.
  useEffect(() => {
    if (lastChange !== undefined) {
      heading.current?.focus()
    }
  }, [lastChange])

  return (
    <>
      <PageHeading ref={heading} tabIndex={-1}>
        {subitem.name}
      </PageHeading>
      {lastChange === 'saved' ? (
        <p role="status">
          {intl.formatMessage({
            id: 'subitems.saved',
            defaultMessage: 'Your changes are saved.',
          })}
        </p>
      ) : null}
      <SubitemFields subitem={subitem} />
      {onEdit === undefined ? null : (
        <div className="flex flex-wrap gap-3">
          <Button onPress={onEdit}>
            <EditIcon />
            {intl.formatMessage({
              id: 'subitems.item.edit',
              defaultMessage: 'Edit',
            })}
          </Button>
        </div>
      )}
    </>
  )
}

function NotFound({ canonicalId }: { canonicalId: string }) {
  const intl = useIntl()
  return (
    <>
      <PageHeading>
        {intl.formatMessage({
          id: 'subitems.notFound.heading',
          defaultMessage: 'Subitem not found',
        })}
      </PageHeading>
      <p>
        {intl.formatMessage(
          {
            id: 'subitems.notFound',
            defaultMessage:
              'This business item has no subitem with the canonical ID {canonicalId}.',
          },
          { canonicalId },
        )}
      </p>
    </>
  )
}

/**
 * Every field of the subitem, with its month in the user's locale, and who wrote it,
 * when, and on what device.
 */
function SubitemFields({ subitem }: { subitem: Subitem }) {
  const intl = useIntl()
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
        {subitem.canonicalId}
      </Detail>
      <Detail term={intl.formatMessage(subitemMessages.month)}>
        {formatMonth(intl, subitem.month)}
      </Detail>
      <Detail
        term={intl.formatMessage({
          id: 'subitems.created',
          defaultMessage: 'Added',
        })}
      >
        {written(subitem.createdAt, subitem.createdDevice)}
      </Detail>
      <Detail
        term={intl.formatMessage({
          id: 'subitems.updated',
          defaultMessage: 'Last changed',
        })}
      >
        {written(subitem.updatedAt, subitem.updatedDevice)}
      </Detail>
    </dl>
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
