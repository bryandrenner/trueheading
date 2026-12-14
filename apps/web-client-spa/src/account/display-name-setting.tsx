import { IconButton } from '@workspace/ui/components/icon-button'
import { StandaloneEditIcon } from '@workspace/ui/components/icons'
import { TextField } from '@workspace/ui/components/text-field'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { ApiForm, FormButton } from '../api-form.tsx'
import { problemMessage, refusalOf } from '../api/problem.ts'
import { UnsavedEditsGuard } from '../unsaved-edits-guard.tsx'
import { accountMessages } from './account-messages.ts'
import { useSaveDisplayName } from './account-mutations.ts'
import {
  DISPLAY_NAME_MAX_LENGTH,
  displayNameRefusal,
  isValidDisplayName,
} from './display-name.ts'

// The API's field, so that its validation error lands on the field.
const DISPLAY_NAME = 'displayName'

/**
 * The user's display name, in account settings, which a pencil beside it turns into a
 * field, to change it in place.
 */
export function DisplayNameSetting({ name }: { name: string }) {
  const intl = useIntl()
  const [isEditing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const hasEdited = useRef(false)

  // Since the field, or the button that left it, which had the focus, is gone.
  useEffect(() => {
    if (!isEditing && hasEdited.current) {
      editButton.current?.focus()
    }
  }, [isEditing])

  function stopEditing() {
    hasEdited.current = true
    setEditing(false)
  }

  return isEditing ? (
    <DisplayNameForm name={name} onDone={stopEditing} />
  ) : (
    <span className="flex items-center gap-2">
      {name}
      <IconButton
        ref={editButton}
        size="icon-sm"
        aria-label={intl.formatMessage({
          id: 'account.displayName.edit',
          defaultMessage: 'Edit display name',
        })}
        onPress={() => {
          setEditing(true)
        }}
      >
        <StandaloneEditIcon />
      </IconButton>
    </span>
  )
}

// The field that changes the name, with Save and Cancel, each of which ends the edit,
// unless saving fails, when it keeps the edit, and says what's wrong.
function DisplayNameForm({
  name,
  onDone,
}: {
  name: string
  onDone: () => void
}) {
  const intl = useIntl()
  const save = useSaveDisplayName()
  const [value, setValue] = useState(name)
  const problem = refusalOf(save.data)
  const isNameRefused = problem?.errors?.[DISPLAY_NAME] !== undefined
  const validationErrors = useMemo(
    () => (isNameRefused ? { [DISPLAY_NAME]: displayNameRefusal(intl) } : {}),
    [intl, isNameRefused],
  )

  async function submit() {
    const result = await save.mutateAsync(value)
    if (result.ok) {
      onDone()
    }
  }

  return (
    <ApiForm
      className="flex w-full max-w-sm flex-col items-start gap-3"
      validationErrors={validationErrors}
      onSubmit={() => {
        void submit()
      }}
    >
      <UnsavedEditsGuard hasEdits={value.trim() !== name} />
      <TextField
        name={DISPLAY_NAME}
        label={intl.formatMessage(accountMessages.displayName)}
        // The term beside it, in account settings, shows what it's for.
        isLabelHidden
        autoComplete="name"
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        // The user just asked to edit it, by the pencil, which is gone.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        value={value}
        onChange={setValue}
        validate={(next) =>
          isValidDisplayName(next) ? null : displayNameRefusal(intl)
        }
      />
      {problem === undefined || isNameRefused ? null : (
        <p role="alert" className="text-sm text-destructive">
          {problemMessage(intl, problem)}
        </p>
      )}
      <div className="flex gap-2">
        <FormButton type="submit" isPending={save.isPending}>
          {intl.formatMessage({
            id: 'account.displayName.save',
            defaultMessage: 'Save',
          })}
        </FormButton>
        <FormButton variant="outline" onPress={onDone}>
          {intl.formatMessage({
            id: 'account.displayName.cancel',
            defaultMessage: 'Cancel',
          })}
        </FormButton>
      </div>
    </ApiForm>
  )
}
