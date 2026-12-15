import { linkOptions } from '@tanstack/react-router'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemAddress } from '../business-items/business-item-address.ts'
import type { Subitem } from './subitem.ts'

// A subitem's pages are under its business item's, at whichever of its addresses
// `businessItemAddress` says the item is: its canonical ID's, the drafts', or the trash's.

/** Where the subitem's page is, under its business item's own address. */
export function subitemAddress(
  businessItem: BusinessItem,
  subitem: Pick<Subitem, 'canonicalId'>,
) {
  const subitemCanonicalId = subitem.canonicalId
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/$subitemCanonicalId',
        params: { ...at.params, subitemCanonicalId },
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/$subitemCanonicalId',
        params: { ...at.params, subitemCanonicalId },
      })
    case '/business-items/~/trash/$id':
      return linkOptions({
        to: '/business-items/~/trash/$id/subitems/$subitemCanonicalId',
        params: { ...at.params, subitemCanonicalId },
      })
  }
}

/**
 * Where a subitem is added to the business item, under its own address. Only an item
 * outside the trash takes one.
 */
export function newSubitemAddress(businessItem: BusinessItem) {
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/~/new',
        params: at.params,
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/~/new',
        params: at.params,
      })
    case '/business-items/~/trash/$id':
      throw new Error(
        `The business item ${businessItem.id} is in the trash, which takes no subitem.`,
      )
  }
}
