import { Button } from '@workspace/ui/components/button'
import { EditIcon } from '@workspace/ui/components/icons'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { useToasts } from '../shell/toasts.ts'
import type { Subitem } from './subitem.ts'
import { subitemAddress } from './subitem-address.ts'
import {
  BackToBusinessItemLink,
  BackToSubitemDraftsLink,
} from './subitem-back-link.tsx'
import { SubitemDraftBadge } from './subitem-draft-badge.tsx'
import { SubitemEditor } from './subitem-editor.tsx'
import { subitemLabel } from './subitem-label.ts'
import { subitemMessages } from './subitem-messages.ts'
import { formatMonth } from './subitem-month.ts'
import { subitemQueries } from './subitem-queries.ts'

/**
 * The page of the business item's finished subitem with the canonical ID, ignoring case,
 * under whichever of the item's addresses it's opened at. When the item isn't at the
 * address, it shows `absent`, as the item's own page does.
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

/**
 * The page of the business item's subitem draft with the ID, since a finished subitem may
 * have its canonical ID, under whichever of the item's addresses it's opened at. Once it's
 * finished, however that happened, it goes to the subitem's own address. When the item
 * isn't at the address, it shows `absent`, as the item's own page does.
 */
export function DraftSubitemPage({
  item,
  absent,
  id,
}: Pick<BusinessItemAtAddress, 'item' | 'absent'> & {
  /** The subitem's ID, as the address has it. */
  id: string
}) {
  return item === null ? (
    absent
  ) : (
    <DraftSubitemAtId key={id} businessItem={item} id={id} />
  )
}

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

  return (
    <EditableSubitem
      businessItem={businessItem}
      subitem={subitem}
      backLink={<BackToBusinessItemLink item={businessItem} />}
      absent={
        <NotFound
          backLink={<BackToBusinessItemLink item={businessItem} />}
          canonicalId={canonicalId}
        />
      }
      refetch={refetch}
    />
  )
}

function DraftSubitemAtId({
  businessItem,
  id,
}: {
  businessItem: BusinessItem
  id: string
}) {
  const { data: subitem, refetch } = useSuspenseQuery(
    subitemQueries.byId(businessItem.id, id),
  )

  return (
    <EditableSubitem
      businessItem={businessItem}
      subitem={subitem?.draft === true ? subitem : null}
      backLink={<BackToSubitemDraftsLink item={businessItem} />}
      absent={
        subitem === null ? (
          <NotFound
            backLink={<BackToSubitemDraftsLink item={businessItem} />}
          />
        ) : (
          <Navigate {...subitemAddress(businessItem, subitem)} replace />
        )
      }
      refetch={refetch}
    />
  )
}

/** How the user last changed the subitem on this page, if they have. */
type LastChange = 'saved' | 'cancelled'

/**
 * The page of a subitem, finished or a draft, which the user edits in place, then sees
 * again, unless its business item is in the trash. Saving it as a draft, or finishing it,
 * moves its page, which the user goes to.
 *
 * While the user edits it, the editor stays, whatever is fetched meanwhile, since it saves
 * over only the version that editing started from, and says when that's no longer the
 * latest. Otherwise, the page shows `absent` once the subitem isn't here.
 */
function EditableSubitem({
  businessItem,
  subitem,
  backLink,
  absent,
  refetch,
}: {
  businessItem: BusinessItem
  /** The subitem, as it's fetched, or `null` once this page no longer shows it. */
  subitem: Subitem | null
  /** Back to the page above this one. */
  backLink: ReactNode
  /** What the page shows when it doesn't show the subitem, such as that it's not found. */
  absent: ReactNode
  /** Fetches the subitem again, such as when it changed elsewhere. */
  refetch: () => unknown
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const toasts = useToasts()
  // The subitem as it was when editing started, rather than as it's fetched, so that
  // saving can't overwrite a newer version unknowingly, and nothing fetched takes the
  // form away.
  const [editing, setEditing] = useState<Subitem>()
  const [lastChange, setLastChange] = useState<LastChange>()

  function saved(before: Subitem, after: Subitem) {
    if (after.draft === before.draft) {
      setEditing(undefined)
      setLastChange('saved')
      return
    }

    // Its page is at another address now. The editor stays until it's left, rather than
    // this page showing what it no longer does.
    toasts.add(
      { title: intl.formatMessage(subitemMessages.saved) },
      { timeout: 5000 },
    )
    void navigate({
      ...subitemAddress(businessItem, after),
      replace: true,
      // The form still holds what was saved.
      ignoreBlocker: true,
    })
  }

  if (editing !== undefined) {
    return (
      <SubitemEditor
        businessItem={businessItem}
        subitem={editing}
        backLink={backLink}
        onSaved={(after) => {
          saved(editing, after)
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

  if (subitem === null) {
    return absent
  }

  return (
    <Page>
      {backLink}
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
      <div className="flex flex-wrap items-center gap-3">
        <PageHeading ref={heading} tabIndex={-1}>
          {subitem.name ?? subitemLabel(intl, subitem)}
        </PageHeading>
        {subitem.draft ? <SubitemDraftBadge /> : null}
      </div>
      {lastChange === 'saved' ? (
        <p role="status">{intl.formatMessage(subitemMessages.saved)}</p>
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

/**
 * That the business item has no subitem at the address: none with the canonical ID, or,
 * without one, none with the ID.
 */
function NotFound({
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

/**
 * Every field of the subitem, with its month in the user's locale, and who wrote it,
 * when, and on what device. Each field that a draft leaves out shows as not set.
 */
function SubitemFields({ subitem }: { subitem: Subitem }) {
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

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-medium">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
