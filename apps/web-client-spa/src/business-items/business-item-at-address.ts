import { createContext, type ReactNode, use } from 'react'
import type { BusinessItem } from './business-item.ts'

/**
 * Whether the BusinessItem is at the address that's opened, as its parent route decides,
 * so that each page under the address gets the same answer. An item's addresses are its
 * canonical ID's, the drafts', and the trash's, as `businessItemAddress` says.
 */
export interface BusinessItemAtAddress {
  /** The item, when it's at the address, or `null` when it isn't. */
  item: BusinessItem | null
  /**
   * What a page under the address shows when the item isn't at it: that no item is, or
   * going to the item's own address. The page decides when, since it may go on showing
   * what it did, such as the editor, while the user edits the item.
   */
  absent: ReactNode
  /** Fetches the item again, such as when it changed elsewhere. */
  refetch: () => unknown
}

/** The BusinessItem at the address, under one of its parent routes, or `null` outside them. */
export const BusinessItemAtAddressContext =
  createContext<BusinessItemAtAddress | null>(null)

/** The BusinessItem at the address, for a page under one of its parent routes. */
export function useBusinessItemAtAddress(): BusinessItemAtAddress {
  const atAddress = use(BusinessItemAtAddressContext)
  if (atAddress === null) {
    throw new Error(
      "Only a page under a business item's address has a business item.",
    )
  }
  return atAddress
}
