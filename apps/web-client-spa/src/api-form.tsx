import { Button } from '@workspace/ui/components/button'
import {
  type ComponentProps,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { Form } from 'react-aria-components'

const NO_ERRORS: Record<string, string> = {}

/**
 * A form whose fields show what's wrong with them, whether their own `validate` finds it,
 * or the API does. React Aria shows a field's mistake once the user leaves it, or submits,
 * when nothing is sent while a field has one, and the first gets the focus. It's the same
 * for a field that the API refused, until the user changes it, or tries again.
 *
 * Its buttons are `FormButton`s.
 *
 * @param validationErrors What the API refused, by the field's `name`. Each new object
 * shows its errors again, so memoize it on the refusal.
 * @param onSubmit Sends what the user entered, once no field has a mistake.
 */
export function ApiForm({
  validationErrors,
  onSubmit,
  formRef,
  ...props
}: Omit<ComponentProps<typeof Form>, 'validationErrors' | 'onSubmit'> & {
  validationErrors: Record<string, string>
  onSubmit: (form: HTMLFormElement) => void
  /** For a caller that calls `showMistakes`. */
  formRef?: RefObject<HTMLFormElement | null>
}) {
  const ownRef = useRef<HTMLFormElement>(null)
  const ref = formRef ?? ownRef
  const [triedAgain, setTriedAgain] = useState<Record<string, string>>()
  const shownErrors =
    triedAgain === validationErrors ? NO_ERRORS : validationErrors

  // So that a field that the API refused doesn't keep the browser from submitting the form
  // again, since what it refused may be acceptable by now. `onSubmit` validates instead.
  // React Aria's `Form` sets the attribute itself, and takes no prop for it.
  useEffect(() => {
    if (ref.current !== null) {
      ref.current.noValidate = true
    }
  }, [ref])

  // React Aria shows the API's errors without moving the focus. Reporting them moves it
  // to the first, as for a mistake that a field found, so that the user hears it.
  useEffect(() => {
    if (Object.keys(shownErrors).length > 0) {
      ref.current?.reportValidity()
    }
  }, [shownErrors, ref])

  return (
    <Form
      {...props}
      ref={ref}
      validationErrors={shownErrors}
      onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        // At once, since a field with an error isn't valid until it's rendered without it.
        flushSync(() => {
          setTriedAgain(validationErrors)
        })
        if (form.reportValidity()) {
          onSubmit(form)
        }
      }}
    />
  )
}

/**
 * Shows what's wrong with each named field as it is now, or drops what no longer is, as
 * leaving the field does, for fields that a change of another affects. It takes effect
 * with the render that the caller's event causes, so it sees that change.
 */
export function showMistakes(
  form: RefObject<HTMLFormElement | null>,
  names: readonly string[],
) {
  for (const element of form.current?.elements ?? []) {
    if (names.includes(element.getAttribute('name') ?? '')) {
      // What React Aria's fields listen for. React ignores it, as no value changed.
      element.dispatchEvent(new Event('change'))
    }
  }
}

/**
 * A button in an `ApiForm`, such as Save or Cancel. Pressing one leaves the focus where it
 * is. Otherwise the field that loses it would show, or drop, its error at once, which moves
 * the button from under the pointer, and the press is lost.
 */
export function FormButton(props: ComponentProps<typeof Button>) {
  return (
    <Button
      // React Aria's `preventFocusOnPress` gives the focus back, once the field has lost
      // it, which is too late.
      onMouseDown={(event) => {
        event.preventDefault()
      }}
      {...props}
    />
  )
}
