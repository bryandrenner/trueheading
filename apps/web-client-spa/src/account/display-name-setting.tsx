import { Button } from '@bryandrenner/ui/components/button'
import { IconButton } from '@bryandrenner/ui/components/icon-button'
import { StandaloneEditIcon } from '@bryandrenner/ui/components/icons'
import { TextField } from '@bryandrenner/ui/components/text-field'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import { internalApi } from '../api/internal-api.ts'
import { attempt, type Problem, problemMessage } from '../api/problem.ts'
import { UnsavedEditsGuard } from '../unsaved-edits-guard.tsx'
import {
  DISPLAY_NAME_MAX_LENGTH,
  displayNameRefusal,
  isValidDisplayName,
} from './display-name.ts'
import { meQuery } from './me-query.ts'

// The API's field, so that its validation error lands on the field.
const DISPLAY_NAME = 'displayName'

/**
 * The user's display name, in account settings, which a pencil beside it turns into a
 * field, to change it in place. Saving it sets who's signed in, as `meQuery` holds them,
 * so that the greeting and the user menu use the new name at once.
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
  const queryClient = useQueryClient()
  const form = useRef<HTMLFormElement>(null)
  const [value, setValue] = useState(name)
  const [hasTriedToSave, setTriedToSave] = useState(false)
  const [isRefusedByApi, setRefusedByApi] = useState(false)
  const [isPending, setPending] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  // The rule shows only once the user has tried to save, so that clearing the field to
  // retype it doesn't scold them first.
  const isInvalid =
    isRefusedByApi || (hasTriedToSave && !isValidDisplayName(value))

  async function save() {
    setTriedToSave(true)
    setProblem(undefined)
    if (!isValidDisplayName(value)) {
      focusField()
      return
    }

    setPending(true)
    const result = await attempt(() =>
      internalApi.PUT('/internal/me/display-name', {
        body: { displayName: value },
      }),
    )
    setPending(false)

    if (result.ok) {
      queryClient.setQueryData(meQuery.queryKey, result.data)
      onDone()
    } else if (result.problem.errors?.[DISPLAY_NAME] !== undefined) {
      setRefusedByApi(true)
      focusField()
    } else {
      setProblem(result.problem)
    }
  }

  // Once React has shown the error, so that the user hears it.
  function focusField() {
    requestAnimationFrame(() => {
      form.current?.querySelector('input')?.focus()
    })
  }

  return (
    <Form
      ref={form}
      className="flex w-full max-w-sm flex-col items-start gap-3"
      // The field shows its own error, from the rule and the API, so the browser's
      // message doesn't stand in.
      validationBehavior="aria"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <UnsavedEditsGuard hasEdits={value.trim() !== name} />
      <TextField
        name={DISPLAY_NAME}
        label={intl.formatMessage({
          id: 'account.displayName',
          defaultMessage: 'Display name',
        })}
        // The term beside it, in account settings, shows what it's for.
        isLabelHidden
        autoComplete="name"
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        // The user just asked to edit it, by the pencil, which is gone.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        value={value}
        onChange={(next) => {
          setValue(next)
          setRefusedByApi(false)
        }}
        isInvalid={isInvalid}
        errorMessage={displayNameRefusal(intl)}
      />
      {problem === undefined ? null : (
        <p role="alert" className="text-sm text-destructive">
          {problemMessage(intl, problem)}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" isPending={isPending}>
          {intl.formatMessage({
            id: 'account.displayName.save',
            defaultMessage: 'Save',
          })}
        </Button>
        <Button variant="outline" onPress={onDone}>
          {intl.formatMessage({
            id: 'account.displayName.cancel',
            defaultMessage: 'Cancel',
          })}
        </Button>
      </div>
    </Form>
  )
}
