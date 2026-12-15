import { Page, PageHeading } from '@workspace/ui/components/page'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { FormButton } from '../api-form.tsx'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { Subitem } from './subitem.ts'
import { SubitemEditConflict } from './subitem-edit-conflict.tsx'
import {
  type EditableField,
  editedFields,
  type SubitemValues,
  toValues,
} from './subitem-form.ts'
import { SubitemForm } from './subitem-form-view.tsx'
import { subitemLabel } from './subitem-label.ts'
import { useUpdateSubitem } from './subitem-mutations.ts'
import { SubitemUnsavedEdits } from './subitem-unsaved-edits.tsx'

/** A save that was refused because the subitem changed meanwhile. */
interface Conflict {
  newer: Subitem
  /** What the user entered, which wasn't saved. */
  values: SubitemValues
}

/**
 * Where a user changes a subitem's name and month, and whether it's a draft, and a
 * draft's canonical ID, though a finished subitem's can't be changed. It saves over only
 * the version that it was given, so the caller keeps giving it the one that editing
 * started from, whatever has been fetched since. When the subitem changed meanwhile, it
 * says where and when, and the user reloads the newer version, with their edits listed
 * beside it, or overwrites it.
 */
export function SubitemEditor({
  businessItem,
  subitem,
  backLink,
  onSaved,
  onCancel,
}: {
  businessItem: BusinessItem
  subitem: Subitem
  /** Back to the page above the subitem's, as its page has it. */
  backLink: ReactNode
  /** Once it's saved, with the subitem as it is now. */
  onSaved: (saved: Subitem) => void
  onCancel: () => void
}) {
  const intl = useIntl()
  const update = useUpdateSubitem(businessItem)
  const heading = useRef<HTMLHeadingElement>(null)
  // The version that the form was filled from, which saving names, until the user
  // reloads a newer one.
  const [base, setBase] = useState(subitem)
  const [conflict, setConflict] = useState<Conflict>()
  const [unsaved, setUnsaved] = useState<{
    values: SubitemValues
    fields: EditableField[]
  }>()
  // What the next save saves over, which is the form's version, unless it overwrites.
  const versionToOverwrite = useRef<number>(undefined)

  // Since the button that was pressed is gone.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  async function save(values: SubitemValues) {
    const version = versionToOverwrite.current ?? base.version
    const result = await update.mutateAsync({ subitem: base, version, values })
    if (result.ok) {
      onSaved(result.data)
    } else if (result.newer !== undefined) {
      setConflict({ newer: result.newer, values })
    }
  }

  function reload({ newer, values }: Conflict) {
    // A user who edited nothing since an earlier reload still sees what they edited
    // before it.
    const fields = editedFields(values, base)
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
      {backLink}
      <PageHeading ref={heading} tabIndex={-1}>
        {intl.formatMessage(
          {
            id: 'subitems.edit.heading',
            defaultMessage: 'Edit {subitem}',
          },
          { subitem: subitemLabel(intl, subitem) },
        )}
      </PageHeading>
      {unsaved === undefined ? null : (
        // So that it takes the focus again after each reload.
        <SubitemUnsavedEdits
          key={base.version}
          values={unsaved.values}
          fields={unsaved.fields}
        />
      )}
      <SubitemForm
        // So that reloading fills it from the newer version.
        key={base.version}
        initialValues={toValues(base)}
        isCanonicalIdEditable={base.draft}
        isPending={update.isPending}
        // The notice says more about a conflict, once the newer version is found.
        problem={refusal?.newer === undefined ? refusal?.problem : undefined}
        onSave={(values) => {
          void save(values)
        }}
        notice={
          conflict === undefined ? null : (
            <SubitemEditConflict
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
              id: 'subitems.edit.cancel',
              defaultMessage: 'Cancel',
            })}
          </FormButton>
        }
      />
    </Page>
  )
}
