import {
  getLocalTimeZone,
  isSameDay,
  parseAbsolute,
  today,
} from '@internationalized/date'
import { useEffect, useRef } from 'react'
import { useIntl } from 'react-intl'
import { FormButton } from '../api-form.tsx'
import type { BusinessItem } from './business-item.ts'

/**
 * Says that a save was refused because the item changed meanwhile, where and when, so
 * that a user editing on two devices can tell which one it was, then offers to reload
 * the newer version, or to overwrite it. It's announced, and takes the focus, since the
 * user has to choose before saving again.
 */
export function BusinessItemEditConflict({
  newer,
  isOverwriting,
  onReload,
  onOverwrite,
}: {
  /** The item as it is now, which the save would have overwritten. */
  newer: BusinessItem
  isOverwriting: boolean
  onReload: () => void
  /** Overwrites it, through the form that this is in. */
  onOverwrite: (form: HTMLFormElement) => void
}) {
  const intl = useIntl()
  const message = useRef<HTMLParagraphElement>(null)

  // Each time a save conflicts, with whichever version is newest by then.
  useEffect(() => {
    message.current?.focus()
  }, [newer.version])

  const when = changedWhen(intl, newer.updatedAt)
  const changed =
    newer.updatedDevice === null
      ? intl.formatMessage(
          {
            id: 'businessItems.conflict.changed',
            defaultMessage:
              'This business item was changed at {when}, after you started editing it.',
          },
          { when },
        )
      : intl.formatMessage(
          {
            id: 'businessItems.conflict.changedOn',
            defaultMessage:
              'This business item was changed on {device} at {when}, after you started editing it.',
          },
          { device: newer.updatedDevice, when },
        )
  const choose = intl.formatMessage({
    id: 'businessItems.conflict.choose',
    defaultMessage:
      'Your edits aren’t saved. Reload to edit the newer version, with your edits listed beside it, or overwrite it with your edits.',
  })

  return (
    <div className="flex w-full flex-col gap-3 rounded-md border border-destructive p-4">
      <p ref={message} role="alert" tabIndex={-1} className="text-sm">
        {changed} {choose}
      </p>
      <div className="flex flex-wrap gap-3">
        <FormButton
          variant="outline"
          onPress={onReload}
          isDisabled={isOverwriting}
        >
          {intl.formatMessage({
            id: 'businessItems.conflict.reload',
            defaultMessage: 'Reload',
          })}
        </FormButton>
        <FormButton
          variant="destructive"
          onPress={({ target }) => {
            const form = target.closest('form')
            if (form !== null) {
              onOverwrite(form)
            }
          }}
          isPending={isOverwriting}
        >
          {intl.formatMessage({
            id: 'businessItems.conflict.overwrite',
            defaultMessage: 'Overwrite',
          })}
        </FormButton>
      </div>
    </div>
  )
}

// The time alone when it was today, in the browser's time zone, as it usually is when
// the user's own devices conflict, or else the date too.
function changedWhen(
  intl: ReturnType<typeof useIntl>,
  updatedAt: string,
): string {
  const timeZone = getLocalTimeZone()
  const isToday = isSameDay(parseAbsolute(updatedAt, timeZone), today(timeZone))
  return intl.formatDate(
    updatedAt,
    isToday
      ? { timeStyle: 'short' }
      : { dateStyle: 'medium', timeStyle: 'short' },
  )
}
