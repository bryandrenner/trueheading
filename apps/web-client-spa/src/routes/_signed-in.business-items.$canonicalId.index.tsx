import { createFileRoute } from '@tanstack/react-router'
import { useBusinessItemAtAddress } from '../business-items/business-item-at-address.ts'
import { EditableBusinessItem } from '../business-items/editable-business-item.tsx'

export const Route = createFileRoute(
  '/_signed-in/business-items/$canonicalId/',
)({ component: BusinessItemRoute })

function BusinessItemRoute() {
  return <EditableBusinessItem {...useBusinessItemAtAddress()} />
}
