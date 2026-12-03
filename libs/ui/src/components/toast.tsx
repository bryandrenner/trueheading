import { cn } from 'cn'
import {
  Button as ButtonPrimitive,
  Text,
  UNSTABLE_Toast as ToastPrimitive,
  UNSTABLE_ToastContent as ToastContentPrimitive,
  UNSTABLE_ToastQueue as ToastQueuePrimitive,
  UNSTABLE_ToastRegion as ToastRegionPrimitive,
} from 'react-aria-components'
import { Button } from './button.tsx'

// The registry's aria-vega style has no toast, so this composes React Aria's, which is
// still `UNSTABLE_`. React Aria announces each toast, moves the focus between toasts with
// F6, keeps a toast open while it has the focus, and labels its region and its close
// button in the browser's language.

/** What a toast says, and what the user can do from it. */
export interface ToastContent {
  /** What happened, such as "Moved elm-planter to the trash." */
  title: string
  /**
   * What the user can do about it, such as undo it. Pressing it closes the toast. A toast
   * with one shouldn't time out, so that every user has the time to act on it.
   */
  action?: { label: string; onAction: () => void }
}

/** The toasts that a GUI shows, in the order that they're added. */
export type ToastQueue = ToastQueuePrimitive<ToastContent>

/** A queue for a GUI's toasts, which its one `Toaster` shows. */
export function createToastQueue(): ToastQueue {
  return new ToastQueuePrimitive<ToastContent>({ maxVisibleToasts: 3 })
}

/** Where the queue's toasts show, at the bottom of the viewport, once in each GUI. */
function Toaster({
  queue,
  className,
}: {
  queue: ToastQueue
  className?: string
}) {
  return (
    <ToastRegionPrimitive
      queue={queue}
      data-slot="toaster"
      className={cn(
        'fixed inset-x-4 bottom-4 z-50 flex flex-col-reverse items-stretch gap-2 outline-none sm:right-4 sm:left-auto sm:w-96',
        className,
      )}
    >
      {({ toast }) => (
        <ToastPrimitive
          toast={toast}
          data-slot="toast"
          className="flex items-center gap-3 rounded-lg border border-border bg-background p-3 text-sm text-foreground shadow-lg outline-none data-focus-visible:ring-3 data-focus-visible:ring-ring/50"
        >
          <ToastContentPrimitive className="min-w-0 flex-1">
            <Text slot="title">{toast.content.title}</Text>
          </ToastContentPrimitive>
          {toast.content.action === undefined ? null : (
            <Button
              variant="outline"
              size="sm"
              onPress={() => {
                toast.content.action?.onAction()
                queue.close(toast.key)
              }}
            >
              {toast.content.action.label}
            </Button>
          )}
          <ButtonPrimitive
            slot="close"
            className="grid size-8 shrink-0 place-content-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-4"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </ButtonPrimitive>
        </ToastPrimitive>
      )}
    </ToastRegionPrimitive>
  )
}

export { Toaster }
