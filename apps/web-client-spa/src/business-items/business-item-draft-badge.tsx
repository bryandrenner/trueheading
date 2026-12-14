import { useIntl } from 'react-intl'

/** Marks a draft, in text, so that it doesn't rely on color alone. */
export function BusinessItemDraftBadge() {
  const intl = useIntl()
  return (
    <span className="rounded-md border border-border px-2 py-0.5 text-sm font-medium text-muted-foreground">
      {intl.formatMessage({
        id: 'businessItems.item.draft',
        defaultMessage: 'Draft',
      })}
    </span>
  )
}
