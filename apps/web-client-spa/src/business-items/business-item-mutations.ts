import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { attempt, type Problem, type Result } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from './business-item.ts'
import {
  type BusinessItemValues,
  toRequest,
  toUpdateRequest,
} from './business-item-form.ts'
import { businessItemQueries } from './business-item-queries.ts'

// Each write of a BusinessItem. It names the version that it was given, so that it can't
// change a newer one unknowingly, and keeps what the web client has of the item, and of
// the lists, up to date. Its `data` is a `Result`, so that a page shows a refusal by its
// code, rather than catching an error.

/** Adds an item, from what the form holds. */
export function useCreateBusinessItem() {
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: (values: BusinessItemValues) =>
      attempt(() =>
        publicApi.POST('/business-items', { body: toRequest(values) }),
      ),
    onSuccess: rememberIfOk(remember),
  })
}

/**
 * How saving an item's changes went. One that was refused because the item changed
 * meanwhile has it as it is now, as `newer`, unless that couldn't be loaded.
 */
export type UpdateResult =
  | { ok: true; data: BusinessItem }
  | { ok: false; problem: Problem; newer?: BusinessItem }

/** Changes every field of an item, but a finished one's canonical ID, to what the form holds. */
export function useUpdateBusinessItem() {
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: async ({
      item,
      version,
      values,
    }: {
      /** The item that the form was filled from. */
      item: BusinessItem
      /** The version to save over, which is a newer one's to overwrite it. */
      version: number
      values: BusinessItemValues
    }): Promise<UpdateResult> => {
      const path = { id: item.id }
      const result = await attempt(() =>
        publicApi.PUT('/business-items/{id}', {
          params: { path, header: ifMatch(version) },
          body: toUpdateRequest(values, item),
        }),
      )
      if (result.ok || result.problem.code !== 'preconditionFailed') {
        return result
      }

      const newer = await attempt(() =>
        publicApi.GET('/business-items/{id}', { params: { path } }),
      )
      return newer.ok ? { ...result, newer: newer.data } : result
    },
    onSuccess: (result) => {
      const current = result.ok ? result.data : result.newer
      if (current !== undefined) {
        remember(current)
      }
    },
  })
}

/** Moves the item to the trash. */
export function useTrashBusinessItem() {
  const queryClient = useQueryClient()
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: (item: BusinessItem) =>
      attempt(() =>
        publicApi.DELETE('/business-items/{id}', {
          params: { path: { id: item.id }, header: ifMatch(item.version) },
        }),
      ),
    onSuccess: (result, item) => {
      if (result.ok) {
        remember(result.data)
      } else if (result.problem.code === 'inTrash') {
        // Someone else moved it there, so it's no longer at its canonical ID.
        forgetCanonicalId(queryClient, item)
      }
    },
  })
}

/** What to bring back from the trash, and how. */
export interface BusinessItemRestore {
  item: BusinessItem
  /**
   * Whether it comes back as a draft, which it does whichever of its values another item
   * has, rather than as it was, which such an item refuses.
   */
  asDraft: boolean
}

/** Brings the item back from the trash, as it was, or as a draft. */
export function useRestoreBusinessItem() {
  const remember = useRememberBusinessItem()
  return useMutation({
    mutationFn: ({ item, asDraft }: BusinessItemRestore) =>
      attempt(() =>
        publicApi.POST('/business-items/{id}/restore', {
          params: {
            path: { id: item.id },
            header: ifMatch(item.version),
            // Only when it's asked for, so that restoring as it was names nothing new.
            ...(asDraft ? { query: { asDraft } } : {}),
          },
        }),
      ),
    onSuccess: rememberIfOk(remember),
  })
}

// A refused write is a success to TanStack Query, since it got an answer.
function rememberIfOk(remember: (item: BusinessItem) => void) {
  return (result: Result<BusinessItem>) => {
    if (result.ok) {
      remember(result.data)
    }
  }
}

// Keeps the item as the API last answered with it, under its ID, and, if it's finished and
// outside the trash, its canonical ID, at which only such an item's page is.
function useRememberBusinessItem() {
  const queryClient = useQueryClient()
  return (item: BusinessItem) => {
    queryClient.setQueryData(businessItemQueries.byId(item.id).queryKey, item)
    if (!item.draft && item.deletedAt === null && item.canonicalId !== null) {
      queryClient.setQueryData(
        businessItemQueries.byCanonicalId(item.canonicalId).queryKey,
        item,
      )
    } else {
      forgetCanonicalId(queryClient, item)
    }
    // Not awaited, so that the write doesn't stay pending until the lists have loaded.
    void queryClient.invalidateQueries({
      queryKey: businessItemQueries.lists(),
    })
  }
}

// Marks the item's canonical ID's entry as wrong, for a draft, or a trashed item, which
// the page at its canonical ID no longer shows, so that a loader asks again. Not refetched
// now, since the page that changed it may still be showing it, and would say that it's not
// found.
function forgetCanonicalId(queryClient: QueryClient, item: BusinessItem) {
  if (item.canonicalId === null) {
    return
  }
  void queryClient.invalidateQueries({
    queryKey: businessItemQueries.byCanonicalId(item.canonicalId).queryKey,
    refetchType: 'none',
  })
}

function ifMatch(version: number) {
  return { 'If-Match': `"${String(version)}"` }
}
