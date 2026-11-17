import { createContext, use } from 'react'

/**
 * Leaves the SPA for a URL that the BFF serves, such as where it signs the browser in
 * or out, which the router can't reach. A component test provides a stand-in, so that
 * its page stays.
 */
export const LeavePageContext = createContext((url: string) => {
  window.location.assign(url)
})

export function useLeavePage(): (url: string) => void {
  return use(LeavePageContext)
}
