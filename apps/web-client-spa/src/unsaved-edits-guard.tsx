import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@bryandrenner/ui/components/alert-dialog'
import { Button } from '@bryandrenner/ui/components/button'
import { useBlocker } from '@tanstack/react-router'
import { useIntl } from 'react-intl'

/**
 * Keeps a form's unsaved edits. While `hasEdits`, leaving the page within the web client,
 * by a link, the navigation, or the browser's back button, asks first, in a dialog, and
 * reloading, closing the tab, or leaving the SPA, such as to sign out, gets the browser's
 * own prompt. A navigation that the form itself starts, such as after a save, passes the
 * router's `ignoreBlocker`, since the form still holds its values when it runs.
 *
 * @example
 * <UnsavedEditsGuard hasEdits={hasEdits(values, initialValues)} />
 */
export function UnsavedEditsGuard({ hasEdits }: { hasEdits: boolean }) {
  const intl = useIntl()
  const blocker = useUnsavedEditsGuard(hasEdits)

  return (
    <AlertDialog
      isOpen={blocker.status === 'blocked'}
      onOpenChange={(isOpen) => {
        // Escape stays, as Keep editing does.
        if (!isOpen && blocker.status === 'blocked') {
          blocker.reset()
        }
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>
          {intl.formatMessage({
            id: 'unsavedEditsGuard.heading',
            defaultMessage: 'Leave without saving?',
          })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {intl.formatMessage({
            id: 'unsavedEditsGuard.description',
            defaultMessage: 'You’ll lose the edits you haven’t saved.',
          })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>
          {intl.formatMessage({
            id: 'unsavedEditsGuard.keepEditing',
            defaultMessage: 'Keep editing',
          })}
        </AlertDialogCancel>
        {/* Not an `AlertDialogAction`, which closes the dialog before its own `onPress`,
            so that `reset` would run first, and `proceed` would do nothing. Leaving
            closes the dialog, as the blocker stops blocking. */}
        <Button
          variant="destructive"
          onPress={() => {
            if (blocker.status === 'blocked') {
              blocker.proceed()
            }
          }}
        >
          {intl.formatMessage({
            id: 'unsavedEditsGuard.leave',
            defaultMessage: 'Leave',
          })}
        </Button>
      </AlertDialogFooter>
    </AlertDialog>
  )
}

/**
 * Blocks leaving the page while `hasEdits`, for a caller that asks in a dialog of its
 * own. While a navigation is blocked, the result's `proceed` goes, and `reset` stays.
 */
export function useUnsavedEditsGuard(hasEdits: boolean) {
  return useBlocker({
    shouldBlockFn: () => hasEdits,
    // The router's `beforeunload` handler doesn't ask `shouldBlockFn`, so a form without
    // edits would otherwise get the browser's prompt too.
    enableBeforeUnload: hasEdits,
    withResolver: true,
  })
}
