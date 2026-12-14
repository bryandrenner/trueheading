import { Button } from '@workspace/ui/components/button'
import { Page, PageHeading } from '@workspace/ui/components/page'
import { getLocalTimeZone } from '@internationalized/date'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { attempt, type Problem } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from './business-item.ts'
import { BackToBusinessItemsLink } from './business-item-back-links.tsx'
import { BusinessItemEditConflict } from './business-item-edit-conflict.tsx'
import {
  type BusinessItemValues,
  type EditableField,
  editedFields,
  toUpdateRequest,
  toValues,
} from './business-item-form.ts'
import {
  BusinessItemForm,
  type BusinessItemFormHandle,
} from './business-item-form-view.tsx'
import { businessItemQueries } from './business-item-queries.ts'
import { BusinessItemUnsavedEdits } from './business-item-unsaved-edits.tsx'

/** A save that was refused because the item changed meanwhile. */
interface Conflict {
  newer: BusinessItem
  /** What the user entered, which wasn't saved. */
  values: BusinessItemValues
}

/**
 * Where a user changes every field of a BusinessItem but its canonical ID. It saves over
 * only the version that it was given, so the caller keeps giving it the one that editing
 * started from, whatever has been fetched since. When the item changed meanwhile, it says
 * where and when, and the user reloads the newer version, with their edits listed beside
 * it, or overwrites it.
 */
export function BusinessItemEditor({
  item,
  onSaved,
  onCancel,
}: {
  item: BusinessItem
  onSaved: () => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const queryClient = useQueryClient()
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<BusinessItemFormHandle>(null)
  // The version that the form was filled from, which saving names, until the user
  // reloads a newer one.
  const [base, setBase] = useState(item)
  const [conflict, setConflict] = useState<Conflict>()
  const [unsaved, setUnsaved] = useState<{
    values: BusinessItemValues
    fields: EditableField[]
  }>()
  const [isOverwriting, setOverwriting] = useState(false)

  // Since the button that was pressed is gone.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  function update(values: BusinessItemValues, version: number) {
    return attempt(() =>
      publicApi.PUT('/business-items/{id}', {
        params: {
          path: { id: base.id },
          header: { 'If-Match': `"${String(version)}"` },
        },
        body: toUpdateRequest(values, base),
      }),
    )
  }

  // A conflict is shown once the newer version is found, so that the message can say
  // where and when it changed. Otherwise the form says only that it changed.
  async function showConflict(
    problem: Problem,
    values: BusinessItemValues,
  ): Promise<boolean> {
    if (problem.code !== 'preconditionFailed') {
      return false
    }

    const newer = await attempt(() =>
      publicApi.GET('/business-items/{id}', {
        params: { path: { id: base.id } },
      }),
    )
    if (!newer.ok) {
      return false
    }

    setConflict({ newer: newer.data, values })
    return true
  }

  function reload({ newer, values }: Conflict) {
    queryClient.setQueryData(
      businessItemQueries.byCanonicalId(newer.canonicalId).queryKey,
      newer,
    )
    // A user who edited nothing since an earlier reload still sees what they edited
    // before it.
    const fields = editedFields(values, base, getLocalTimeZone())
    if (fields.length > 0) {
      setUnsaved({ values, fields })
    } else if (unsaved === undefined) {
      // Since nothing else takes the focus from the buttons that are gone.
      heading.current?.focus()
    }
    setBase(newer)
    setConflict(undefined)
  }

  function overwrite({ newer }: Conflict) {
    form.current?.saveWith(async (values) => {
      setOverwriting(true)
      try {
        return await update(values, newer.version)
      } finally {
        setOverwriting(false)
      }
    })
  }

  return (
    <Page>
      <BackToBusinessItemsLink />
      <PageHeading ref={heading} tabIndex={-1}>
        {intl.formatMessage(
          {
            id: 'businessItems.edit.heading',
            defaultMessage: 'Edit {canonicalId}',
          },
          { canonicalId: item.canonicalId },
        )}
      </PageHeading>
      {unsaved === undefined ? null : (
        // So that it takes the focus again after each reload.
        <BusinessItemUnsavedEdits
          key={base.version}
          values={unsaved.values}
          fields={unsaved.fields}
        />
      )}
      <BusinessItemForm
        // So that reloading fills it from the newer version.
        key={base.version}
        ref={form}
        initialValues={toValues(base, getLocalTimeZone())}
        isNew={false}
        save={(values) => update(values, base.version)}
        onRefused={showConflict}
        notice={
          conflict === undefined ? null : (
            <BusinessItemEditConflict
              newer={conflict.newer}
              isOverwriting={isOverwriting}
              onReload={() => {
                reload(conflict)
              }}
              onOverwrite={() => {
                overwrite(conflict)
              }}
            />
          )
        }
        onSaved={(saved) => {
          queryClient.setQueryData(
            businessItemQueries.byCanonicalId(saved.canonicalId).queryKey,
            saved,
          )
          onSaved()
        }}
        cancel={
          <Button variant="outline" onPress={onCancel}>
            {intl.formatMessage({
              id: 'businessItems.edit.cancel',
              defaultMessage: 'Cancel',
            })}
          </Button>
        }
      />
    </Page>
  )
}
