import { Button } from '@workspace/ui/components/button'
import { DeleteIcon, EditIcon } from '@workspace/ui/components/icons'
import { Page } from '@workspace/ui/components/page'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Navigate, useNavigate } from '@tanstack/react-router'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type IntlShape, useIntl } from 'react-intl'
import type { Problem } from '../api/problem.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemAddress } from '../business-items/business-item-address.ts'
import type { BusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { useToasts } from '../shell/toasts.ts'
import type { Subitem } from './subitem.ts'
import { subitemAddress, trashedSubitemAddress } from './subitem-address.ts'
import {
  BackToBusinessItemLink,
  BackToSubitemDraftsLink,
} from './subitem-back-link.tsx'
import {
  SubitemFields,
  SubitemHeading,
  SubitemNotFound,
} from './subitem-details.tsx'
import { SubitemEditor } from './subitem-editor.tsx'
import { subitemMessages } from './subitem-messages.ts'
import { useTrashSubitem } from './subitem-mutations.ts'
import { subitemProblemMessage } from './subitem-problem.ts'
import { subitemQueries } from './subitem-queries.ts'
import { useSubitemTrashToast } from './subitem-trash-toast.ts'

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
 * finished, or in the trash, however that happened, it goes to the subitem's own address. When the item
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
        <SubitemNotFound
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
      subitem={
        subitem?.draft === true && subitem.deletedAt === null ? subitem : null
      }
      backLink={<BackToSubitemDraftsLink item={businessItem} />}
      absent={
        subitem === null ? (
          <SubitemNotFound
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
 * The page of a subitem outside the trash, finished or a draft, which the user edits in
 * place, then sees again, unless its business item is in the trash. Saving it as a draft,
 * or finishing it, moves its page, which the user goes to. Deleting it moves it to the
 * trash, and goes to its business item's page, with a toast that undoes it.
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
  const trash = useTrashSubitem(businessItem)
  const showTrashToast = useSubitemTrashToast(businessItem)
  // The subitem as it was when editing started, rather than as it's fetched, so that
  // saving can't overwrite a newer version unknowingly, and nothing fetched takes the
  // form away.
  const [editing, setEditing] = useState<Subitem>()
  const [lastChange, setLastChange] = useState<LastChange>()
  const [refusal, setRefusal] = useState<string>()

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

  async function moveToTrash(current: Subitem) {
    setRefusal(undefined)
    const result = await trash.mutateAsync(current)
    if (result.ok) {
      showTrashToast(result.data)
      void navigate(businessItemAddress(businessItem))
      return
    }

    if (result.problem.code === 'inTrash') {
      // Someone else moved it there, so its page is there now.
      toasts.add(
        {
          title: intl.formatMessage({
            id: 'subitems.trash.alreadyTrashed',
            defaultMessage: 'This subitem was already moved to the trash.',
          }),
        },
        { timeout: 5000 },
      )
      void navigate({
        ...trashedSubitemAddress(businessItem, current.id),
        replace: true,
      })
      return
    }

    // It changed elsewhere, which the page then shows, so that the user can try again
    // with the newer version.
    if (result.problem.code === 'preconditionFailed') {
      void refetch()
    }
    setRefusal(refusalMessage(intl, result.problem))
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

  // As a business item in the trash takes no new subitem, none of its subitems is
  // changed, or deleted, there.
  const isChangeable = businessItem.deletedAt === null
  return (
    <Page>
      {backLink}
      <SubitemDetails
        subitem={subitem}
        isChangeable={isChangeable}
        lastChange={lastChange}
        refusal={refusal}
        isDeleting={trash.isPending}
        onEdit={
          isChangeable
            ? () => {
                setRefusal(undefined)
                setEditing(subitem)
              }
            : undefined
        }
        onDelete={
          isChangeable
            ? () => {
                void moveToTrash(subitem)
              }
            : undefined
        }
      />
    </Page>
  )
}

function refusalMessage(intl: IntlShape, problem: Problem): string {
  return problem.code === 'preconditionFailed'
    ? intl.formatMessage(subitemMessages.changedSinceLoaded)
    : subitemProblemMessage(intl, problem)
}

function SubitemDetails({
  subitem,
  isChangeable,
  lastChange,
  refusal,
  isDeleting,
  onEdit,
  onDelete,
}: {
  subitem: Subitem
  /** Whether it can be changed, which it can't while its business item is in the trash. */
  isChangeable: boolean
  /** How the user last changed it, if they have, on this page. */
  lastChange: LastChange | undefined
  /** Why deleting it was refused, if it was. */
  refusal: string | undefined
  isDeleting: boolean
  /** Edits it, unless it can't be changed. */
  onEdit: (() => void) | undefined
  /** Moves it to the trash, unless it can't be changed. */
  onDelete: (() => void) | undefined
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
      <SubitemHeading
        subitem={subitem}
        ref={heading}
        actions={
          onEdit === undefined && onDelete === undefined ? undefined : (
            <>
              {onEdit === undefined ? null : (
                <Button onPress={onEdit}>
                  <EditIcon />
                  {intl.formatMessage({
                    id: 'subitems.item.edit',
                    defaultMessage: 'Edit',
                  })}
                </Button>
              )}
              {/* Rather than asking first, since the toast that says so undoes it. */}
              {onDelete === undefined ? null : (
                <Button
                  variant="destructive"
                  isPending={isDeleting}
                  onPress={onDelete}
                >
                  <DeleteIcon />
                  {intl.formatMessage({
                    id: 'subitems.item.delete',
                    defaultMessage: 'Delete',
                  })}
                </Button>
              )}
            </>
          )
        }
      />
      {isChangeable ? null : (
        <p>{intl.formatMessage(subitemMessages.businessItemInTrash)}</p>
      )}
      {lastChange === 'saved' ? (
        <p role="status">{intl.formatMessage(subitemMessages.saved)}</p>
      ) : null}
      {refusal === undefined ? null : <p role="alert">{refusal}</p>}
      <SubitemFields subitem={subitem} />
    </>
  )
}
