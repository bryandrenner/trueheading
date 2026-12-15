import { useMutation, useQueryClient } from '@tanstack/react-query'
import { attempt, type Problem } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import type { Subitem } from './subitem.ts'
import {
  type SubitemValues,
  toRequest,
  toUpdateRequest,
} from './subitem-form.ts'
import { subitemQueries } from './subitem-queries.ts'

// Each write of a subitem. One that changes a subitem names the version that it was given,
// so that it can't change a newer one unknowingly. Its `data` is a `Result`, so that a page
// shows a refusal by its code, rather than catching an error.

/** Adds a subitem to the business item, from what the form holds. */
export function useCreateSubitem(businessItem: BusinessItem) {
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

/** Changes every field of a subitem of the business item, but its canonical ID, to what the form holds. */
export function useUpdateSubitem(businessItem: BusinessItem) {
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
          params: { path, header: { 'If-Match': `"${String(version)}"` } },
          body: toUpdateRequest(values),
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
    },
  })
}

// Keeps the subitem as the API last answered with it, at its canonical ID, where its page
// finds it, and refreshes its business item's lists, which list it in its month.
function useRememberSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
  return (subitem: Subitem) => {
    queryClient.setQueryData(
      subitemQueries.byCanonicalId(businessItem.id, subitem.canonicalId)
        .queryKey,
      subitem,
    )
    // Not awaited, so that the write doesn't stay pending until the lists have loaded.
    void queryClient.invalidateQueries({
      queryKey: subitemQueries.lists(businessItem.id),
    })
  }
}
