import { linkOptions } from '@tanstack/react-router'
import type { BusinessItem } from '../business-items/business-item.ts'
import { businessItemAddress } from '../business-items/business-item-address.ts'
import type { Subitem } from './subitem.ts'

// A subitem's pages are under its business item's, at whichever of its addresses
// `businessItemAddress` says the item is: its canonical ID's, the drafts', or the trash's.
// Each has its own subitem drafts and subitem trash, under `…/subitems/~/`.

/**
 * Where the subitem's page is, under its business item's own address: a finished
 * subitem's at its canonical ID, and a draft's, or a trashed subitem's, by its ID, among
 * the drafts, or in the trash, since a finished subitem may have its canonical ID. A
 * subitem's page goes here once the subitem moves, such as when it's finished, or
 * restored.
 */
export function subitemAddress(
  businessItem: BusinessItem,
  subitem: Pick<Subitem, 'id' | 'canonicalId' | 'draft' | 'deletedAt'>,
) {
  if (subitem.deletedAt !== null) {
    return trashedSubitemAddress(businessItem, subitem.id)
  }
  return subitem.draft
    ? draftSubitemAddress(businessItem, subitem.id)
    : finishedSubitemAddress(businessItem, finishedCanonicalId(subitem))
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

/** Where the business item's subitem drafts are listed, under its own address. */
export function subitemDraftsAddress(businessItem: BusinessItem) {
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/~/drafts',
        params: at.params,
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/~/drafts',
        params: at.params,
      })
    case '/business-items/~/trash/$id':
      return linkOptions({
        to: '/business-items/~/trash/$id/subitems/~/drafts',
        params: at.params,
      })
  }
}

/** Where the business item's subitem trash is listed, under its own address. */
export function subitemTrashAddress(businessItem: BusinessItem) {
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/~/trash',
        params: at.params,
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/~/trash',
        params: at.params,
      })
    case '/business-items/~/trash/$id':
      return linkOptions({
        to: '/business-items/~/trash/$id/subitems/~/trash',
        params: at.params,
      })
  }
}

function finishedSubitemAddress(
  businessItem: BusinessItem,
  subitemCanonicalId: string,
) {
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

function draftSubitemAddress(businessItem: BusinessItem, subitemId: string) {
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/~/drafts/$subitemId',
        params: { ...at.params, subitemId },
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/~/drafts/$subitemId',
        params: { ...at.params, subitemId },
      })
    case '/business-items/~/trash/$id':
      return linkOptions({
        to: '/business-items/~/trash/$id/subitems/~/drafts/$subitemId',
        params: { ...at.params, subitemId },
      })
  }
}

/**
 * Where the subitem's page is while it's in the trash, by its ID, under its business
 * item's own address, as when someone else deleted it meanwhile.
 */
export function trashedSubitemAddress(
  businessItem: BusinessItem,
  subitemId: string,
) {
  const at = businessItemAddress(businessItem)
  switch (at.to) {
    case '/business-items/$canonicalId':
      return linkOptions({
        to: '/business-items/$canonicalId/subitems/~/trash/$subitemId',
        params: { ...at.params, subitemId },
      })
    case '/business-items/~/drafts/$id':
      return linkOptions({
        to: '/business-items/~/drafts/$id/subitems/~/trash/$subitemId',
        params: { ...at.params, subitemId },
      })
    case '/business-items/~/trash/$id':
      return linkOptions({
        to: '/business-items/~/trash/$id/subitems/~/trash/$subitemId',
        params: { ...at.params, subitemId },
      })
  }
}

// A finished subitem's, which it always has, as the API makes sure.
function finishedCanonicalId(subitem: Pick<Subitem, 'id' | 'canonicalId'>) {
  if (subitem.canonicalId === null) {
    throw new Error(`The finished subitem ${subitem.id} has no canonical ID.`)
  }
  return subitem.canonicalId
}
