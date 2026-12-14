import { useMutation, useQueryClient } from '@tanstack/react-query'
import { attempt, type Result } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from './business-item.ts'
import { businessItemQueries } from './business-item-queries.ts'

// Each write of a BusinessItem. It names the version that it was given, so that it can't
// change a newer one unknowingly, and keeps what the web client has of the item, and of
// the lists, up to date. Its `data` is a `Result`, so that a page shows a refusal by its
// code, rather than catching an error.

/** Moves the item to the trash. */
export function useTrashBusinessItem() {
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: (item: BusinessItem) =>
      attempt(() =>
        publicApi.DELETE('/business-items/{id}', {
          params: { path: { id: item.id }, header: ifMatch(item.version) },
        }),
      ),
    onSuccess: remember,
  })
}

/** Brings the item back from the trash. */
export function useRestoreBusinessItem() {
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: (item: BusinessItem) =>
      attempt(() =>
        publicApi.POST('/business-items/{id}/restore', {
          params: { path: { id: item.id }, header: ifMatch(item.version) },
        }),
      ),
    onSuccess: remember,
  })
}

// Keeps the item that a write answered with, unless the write was refused, which is a
// success to TanStack Query, since it got an answer.
function useRememberBusinessItem() {
  const queryClient = useQueryClient()
  return (result: Result<BusinessItem>) => {
    if (!result.ok) {
      return
    }
    queryClient.setQueryData(
      businessItemQueries.byCanonicalId(result.data.canonicalId).queryKey,
      result.data,
    )
    // Not awaited, so that the write doesn't stay pending until the lists have loaded.
    void queryClient.invalidateQueries({
      queryKey: businessItemQueries.lists(),
    })
  }
}

function ifMatch(version: number) {
  return { 'If-Match': `"${String(version)}"` }
}
