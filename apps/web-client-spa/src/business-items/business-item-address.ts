import { linkOptions } from '@tanstack/react-router'
import type { BusinessItem } from './business-item.ts'

/**
 * Where the item's page is: a finished item's at its canonical ID, and a draft's, or a
 * trashed item's, by its ID, among the drafts, or in the trash, since another item may
 * have its canonical ID. An item's page goes here once the item moves, such as when it's
 * finished, or restored.
 */
export function businessItemAddress(item: BusinessItem) {
  if (item.deletedAt !== null) {
    return linkOptions({
      to: '/business-items/~/trash/$id',
      params: { id: item.id },
    })
  }
  if (item.draft) {
    return linkOptions({
      to: '/business-items/~/drafts/$id',
      params: { id: item.id },
    })
  }
  return linkOptions({
    to: '/business-items/$canonicalId',
    params: { canonicalId: item.canonicalId },
  })
}
