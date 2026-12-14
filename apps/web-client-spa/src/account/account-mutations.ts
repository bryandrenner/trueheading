import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { components } from '@workspace/api-client/internal'
import { internalApi } from '../api/internal-api.ts'
import { attempt, type Result } from '../api/problem.ts'
import { joinQuery } from './join-query.ts'
import { meQuery } from './me-query.ts'

type Schemas = components['schemas']

// Each write to the signed-in user's account. Its `data` is a `Result`, so that a page
// shows a refusal by its code, rather than catching an error.

/**
 * Saves the user's display name, and sets who's signed in, as `meQuery` holds them, so
 * that the greeting and the user menu use the new name at once.
 */
export function useSaveDisplayName() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (displayName: string) =>
      attempt(() =>
        internalApi.PUT('/internal/me/display-name', { body: { displayName } }),
      ),
    onSuccess: (result) => {
      if (result.ok) {
        queryClient.setQueryData(meQuery.queryKey, result.data)
      }
    },
  })
}

/** Joins the product, which makes the user a member of a team. */
export function useJoin() {
  const reloadJoinStatus = useReloadJoinStatus()
  return useMutation({
    mutationFn: (body: Schemas['JoinRequest']) =>
      attempt(() => internalApi.POST('/internal/join', { body })),
    onSuccess: reloadJoinStatus,
  })
}

/** Accepts the current terms, or privacy policy, for a user who has joined. */
export function useAcceptLegalDocuments() {
  const reloadJoinStatus = useReloadJoinStatus()
  return useMutation({
    mutationFn: (body: Schemas['LegalAcceptanceRequest']) =>
      attempt(() => internalApi.POST('/internal/legal-acceptances', { body })),
    onSuccess: reloadJoinStatus,
  })
}

// Waits until it's loaded, so that the write stays pending until the gate shows what's
// next: the product, once joined, or what joining asks now, when the documents changed, or
// the user isn't who the page thought.
function useReloadJoinStatus() {
  const queryClient = useQueryClient()
  return async (result: Result) => {
    if (
      result.ok ||
      result.problem.code === 'legalDocumentsChanged' ||
      result.problem.code === 'joinRequired'
    ) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: joinQuery.queryKey }),
        queryClient.invalidateQueries({ queryKey: meQuery.queryKey }),
      ])
    }
  }
}
