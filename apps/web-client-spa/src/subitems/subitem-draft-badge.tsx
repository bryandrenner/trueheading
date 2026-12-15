import { useIntl } from 'react-intl'

/** Marks a subitem draft, in text, so that it doesn't rely on color alone. */
export function SubitemDraftBadge() {
  const intl = useIntl()
  return (
    <span className="rounded-md border border-border px-2 py-0.5 text-sm font-medium text-muted-foreground">
      {intl.formatMessage({
        id: 'subitems.item.draft',
        defaultMessage: 'Draft',
      })}
    </span>
  )
}
