import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { attempt, type Problem } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemQueries } from '../business-items/business-item-queries.ts'
import type { Subitem } from './subitem.ts'
import {
  type SubitemValues,
  toRequest,
  toUpdateRequest,
} from './subitem-form.ts'
import { subitemQueries } from './subitem-queries.ts'

// Each write of a subitem. One that changes a subitem names the version that it was given,
// so that it can't change a newer one unknowingly. Its `data` is a `Result`, so that a page
// shows a refusal by its code, rather than catching an error. One that's refused because
// the business item is in the trash marks what's known of it as wrong.

/** Adds a subitem to the business item, from what the form holds. */
export function useCreateSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  const remember = useRememberSubitem(businessItem)
  return useMutation({
    mutationFn: (values: SubitemValues) =>
      attempt(() =>
        publicApi.POST('/business-items/{businessItemId}/subitems', {
          params: { path: { businessItemId: businessItem.id } },
          body: toRequest(values),
        }),
      ),
    onSuccess: (result) => {
      if (result.ok) {
        remember(result.data)
      } else {
        forgetTrashedBusinessItem(queryClient, result.problem)
      }
    },
  })
}

/**
 * How saving a subitem's changes went. One that was refused because the subitem changed
 * meanwhile has it as it is now, as `newer`, unless that couldn't be loaded.
 */
export type SubitemUpdateResult =
  { ok: true; data: Subitem } | { ok: false; problem: Problem; newer?: Subitem }

/**
 * Changes every field of a subitem of the business item to what the form holds, but a
 * finished subitem's canonical ID, which it keeps.
 */
export function useUpdateSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  const remember = useRememberSubitem(businessItem)
  return useMutation({
    mutationFn: async ({
      subitem,
      version,
      values,
    }: {
      /** The subitem that the form was filled from. */
      subitem: Subitem
      /** The version to save over, which is a newer one's to overwrite it. */
      version: number
      values: SubitemValues
    }): Promise<SubitemUpdateResult> => {
      const path = { businessItemId: businessItem.id, id: subitem.id }
      const result = await attempt(() =>
        publicApi.PUT('/business-items/{businessItemId}/subitems/{id}', {
          params: { path, header: ifMatch(version) },
          body: toUpdateRequest(values, subitem),
        }),
      )
      if (result.ok || result.problem.code !== 'preconditionFailed') {
        return result
      }

      const newer = await attempt(() =>
        publicApi.GET('/business-items/{businessItemId}/subitems/{id}', {
          params: { path },
        }),
      )
      return newer.ok ? { ...result, newer: newer.data } : result
    },
    onSuccess: (result) => {
      const current = result.ok ? result.data : result.newer
      if (current !== undefined) {
        remember(current)
      }
      if (!result.ok) {
        forgetTrashedBusinessItem(queryClient, result.problem)
      }
    },
  })
}

/** Moves a subitem of the business item to its subitem trash. */
export function useTrashSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  const remember = useRememberSubitem(businessItem)
  return useMutation({
    mutationFn: (subitem: Subitem) =>
      attempt(() =>
        publicApi.DELETE('/business-items/{businessItemId}/subitems/{id}', {
          params: {
            path: { businessItemId: businessItem.id, id: subitem.id },
            header: ifMatch(subitem.version),
          },
        }),
      ),
    onSuccess: (result, subitem) => {
      if (result.ok) {
        remember(result.data)
      } else if (result.problem.code === 'inTrash') {
        // Someone else moved it there, so it's no longer at its canonical ID.
        forgetCanonicalId(queryClient, businessItem, subitem)
      } else {
        forgetTrashedBusinessItem(queryClient, result.problem)
      }
    },
  })
}

/** What to bring back from the subitem trash, and how. */
export interface SubitemRestore {
  subitem: Subitem
  /**
   * Whether it comes back as a draft, which it does whichever of its values another
   * subitem has, rather than as it was, which such a subitem refuses.
   */
  asDraft: boolean
}

/** Brings a subitem of the business item back from the trash, as it was, or as a draft. */
export function useRestoreSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  const remember = useRememberSubitem(businessItem)
  return useMutation({
    mutationFn: ({ subitem, asDraft }: SubitemRestore) =>
      attempt(() =>
        publicApi.POST(
          '/business-items/{businessItemId}/subitems/{id}/restore',
          {
            params: {
              path: { businessItemId: businessItem.id, id: subitem.id },
              header: ifMatch(subitem.version),
              // Only when it's asked for, so that restoring as it was names nothing new.
              ...(asDraft ? { query: { asDraft } } : {}),
            },
          },
        ),
      ),
    onSuccess: (result) => {
      if (result.ok) {
        remember(result.data)
      } else {
        forgetTrashedBusinessItem(queryClient, result.problem)
      }
    },
  })
}

// Keeps the subitem as the API last answered with it, under its ID, and, if it's finished
// and outside the trash, its canonical ID, at which only such a subitem's page is, and
// refreshes its business item's lists, which list it in its month, among the drafts, or in
// the trash.
function useRememberSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  return (subitem: Subitem) => {
    queryClient.setQueryData(
      subitemQueries.byId(businessItem.id, subitem.id).queryKey,
      subitem,
    )
    if (
      !subitem.draft &&
      subitem.deletedAt === null &&
      subitem.canonicalId !== null
    ) {
      queryClient.setQueryData(
        subitemQueries.byCanonicalId(businessItem.id, subitem.canonicalId)
          .queryKey,
        subitem,
      )
    } else {
      forgetCanonicalId(queryClient, businessItem, subitem)
    }
    // Not awaited, so that the write doesn't stay pending until the lists have loaded.
    void queryClient.invalidateQueries({
      queryKey: subitemQueries.lists(businessItem.id),
    })
  }
}

// Marks the subitem's canonical ID's entry as wrong, for a draft, or a trashed subitem,
// which the page at its canonical ID no longer shows, so that a loader asks again. Not refetched now, since the
// page that changed it may still be showing it, and would say that it's not found.
function forgetCanonicalId(
  queryClient: QueryClient,
  businessItem: BusinessItem,
  subitem: Subitem,
) {
  if (subitem.canonicalId === null) {
    return
  }
  void queryClient.invalidateQueries({
    queryKey: subitemQueries.byCanonicalId(businessItem.id, subitem.canonicalId)
      .queryKey,
    refetchType: 'none',
  })
}

// Marks what's known of every business item as wrong, once a write is refused because the
// subitem's business item is in the trash, which someone else moved it to, so that its
// pages go to its address in the trash, and its lists move it there, as each loads again.
// Not refetched now, since the page that was refused is still showing it, and the user may
// still be editing the subitem there.
function forgetTrashedBusinessItem(queryClient: QueryClient, problem: Problem) {
  if (problem.code !== 'businessItemInTrash') {
    return
  }
  void queryClient.invalidateQueries({
    queryKey: businessItemQueries.all(),
    refetchType: 'none',
  })
}

function ifMatch(version: number) {
  return { 'If-Match': `"${String(version)}"` }
}
