import { createContext, use } from 'react'

/**
 * Leaves the SPA for a URL that the identity host serves, such as a client's
 * authorization request, which the router can't reach. A component test provides a
 * stand-in, so that its page stays.
 */
export const LeavePageContext = createContext((url: string) => {
  window.location.assign(url)
})

export function useLeavePage(): (url: string) => void {
  return use(LeavePageContext)
}
