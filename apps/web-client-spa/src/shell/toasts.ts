import type { ToastQueue } from '@bryandrenner/ui/components/toast'
import { createContext, use } from 'react'

/**
 * The signed-in GUI's toasts, which `SignedInLayout` shows, so that one outlives the page
 * that added it, such as an item's page that's left once the item is deleted.
 */
export const ToastsContext = createContext<ToastQueue | null>(null)

/** The signed-in GUI's toasts, on a route under `_signed-in`. */
export function useToasts(): ToastQueue {
  const toasts = use(ToastsContext)
  if (toasts === null) {
    throw new Error('Only a route under `_signed-in` has toasts.')
  }
  return toasts
}
