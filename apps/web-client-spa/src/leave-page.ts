import { useRouteContext } from '@tanstack/react-router'

/** Leaves the SPA for a URL that the BFF serves, as the router's context says. */
export function useLeavePage(): (url: string) => void {
  return useRouteContext({
    from: '__root__',
    select: ({ leavePage }) => leavePage,
  })
}
