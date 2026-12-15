import { useMutation, useQueryClient } from '@tanstack/react-query'
import { attempt } from '../api/problem.ts'
import { publicApi } from '../api/public-api.ts'
import type { BusinessItem } from '../business-items/business-item.ts'
import { type SubitemValues, toRequest } from './subitem-form.ts'
import { subitemQueries } from './subitem-queries.ts'

// Each write of a subitem. Its `data` is a `Result`, so that a page shows a refusal by
// its code, rather than catching an error.

/** Adds a subitem to the business item, from what the form holds. */
export function useCreateSubitem(businessItem: BusinessItem) {
  const queryClient = useQueryClient()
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
        // As the API answered, at its canonical ID, where its page finds it.
        queryClient.setQueryData(
          subitemQueries.byCanonicalId(businessItem.id, result.data.canonicalId)
            .queryKey,
          result.data,
        )
        // Its business item's page lists it, in its month.
        void queryClient.invalidateQueries({
          queryKey: subitemQueries.lists(businessItem.id),
        })
      }
    },
  })
}
