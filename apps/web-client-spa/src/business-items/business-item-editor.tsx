import { Page, PageHeading } from '@workspace/ui/components/page'
import { getLocalTimeZone } from '@internationalized/date'
import { useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { FormButton } from '../api-form.tsx'
import type { BusinessItem } from './business-item.ts'
import { BackFromItemLink } from './business-item-back-links.tsx'
import { businessItemLabel } from './business-item-label.ts'
import { BusinessItemEditConflict } from './business-item-edit-conflict.tsx'
import {
  type BusinessItemValues,
  type EditableField,
  editedFields,
  toValues,
} from './business-item-form.ts'
import { BusinessItemForm } from './business-item-form-view.tsx'
import { useUpdateBusinessItem } from './business-item-mutations.ts'
import { BusinessItemUnsavedEdits } from './business-item-unsaved-edits.tsx'

/** A save that was refused because the item changed meanwhile. */
interface Conflict {
  newer: BusinessItem
  /** What the user entered, which wasn't saved. */
  values: BusinessItemValues
}

/**
 * Where a user changes every field of a BusinessItem, its canonical ID too, while it's a
 * draft. It saves over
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
  /** Once it's saved, with the item as it is now. */
  onSaved: (saved: BusinessItem) => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const update = useUpdateBusinessItem()
  const heading = useRef<HTMLHeadingElement>(null)
  // The version that the form was filled from, which saving names, until the user
  // reloads a newer one.
  const [base, setBase] = useState(item)
  const [conflict, setConflict] = useState<Conflict>()
  const [unsaved, setUnsaved] = useState<{
    values: BusinessItemValues
    fields: EditableField[]
  }>()
  // What the next save saves over, which is the form's version, unless it overwrites.
  const versionToOverwrite = useRef<number>(undefined)

  // Since the button that was pressed is gone.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  async function save(values: BusinessItemValues) {
    const version = versionToOverwrite.current ?? base.version
    const result = await update.mutateAsync({ item: base, version, values })
    if (result.ok) {
      onSaved(result.data)
    } else if (result.newer !== undefined) {
      setConflict({ newer: result.newer, values })
    }
  }

  function reload({ newer, values }: Conflict) {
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
    update.reset()
  }

  // As pressing Save does, so that nothing is sent while a field has a mistake. The form
  // saves before `requestSubmit` returns, if it does.
  function overwrite({ newer }: Conflict, form: HTMLFormElement) {
    versionToOverwrite.current = newer.version
    form.requestSubmit()
    versionToOverwrite.current = undefined
  }

  const refusal = update.data?.ok === false ? update.data : undefined

  return (
    <Page>
      <BackFromItemLink item={item} />
      <PageHeading ref={heading} tabIndex={-1}>
        {intl.formatMessage(
          {
            id: 'businessItems.edit.heading',
            defaultMessage: 'Edit {item}',
          },
          { item: businessItemLabel(intl, item) },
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
        initialValues={toValues(base, getLocalTimeZone())}
        isCanonicalIdEditable={base.draft}
        isPending={update.isPending}
        // The notice says more about a conflict, once the newer version is found.
        problem={refusal?.newer === undefined ? refusal?.problem : undefined}
        onSave={(values) => {
          void save(values)
        }}
        notice={
          conflict === undefined ? null : (
            <BusinessItemEditConflict
              newer={conflict.newer}
              isOverwriting={
                update.isPending &&
                update.variables.version === conflict.newer.version
              }
              onReload={() => {
                reload(conflict)
              }}
              onOverwrite={(form) => {
                overwrite(conflict, form)
              }}
            />
          )
        }
        cancel={
          <FormButton variant="outline" onPress={onCancel}>
            {intl.formatMessage({
              id: 'businessItems.edit.cancel',
              defaultMessage: 'Cancel',
            })}
          </FormButton>
        }
      />
    </Page>
  )
}
