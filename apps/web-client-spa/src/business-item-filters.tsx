import { Button } from '@bryandrenner/ui/components/button'
import { ClearIcon } from '@bryandrenner/ui/components/icons'
import { DateTimeField } from '@bryandrenner/ui/components/date-time-field'
import { RadioGroup } from '@bryandrenner/ui/components/radio-group'
import { type CalendarDate, parseDate } from '@internationalized/date'
import { useState } from 'react'
import { Form } from 'react-aria-components'
import { useIntl } from 'react-intl'
import { TIERS } from './business-item-form.ts'
import {
  type BusinessItemListSearch,
  parseListSearch,
} from './business-item-list.ts'

// What a group's choice of no filter submits.
const ANY = 'any'
const ONLY_DRAFTS = 'true'
const NOT_DRAFTS = 'false'

/**
 * Where a user chooses the list's filters, which apply together, once they say so, rather
 * than as they type a date. Clearing them keeps the sort.
 */
export function BusinessItemFilters({
  search,
  onSearchChange,
}: {
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const [tier, setTier] = useState(tierOf(search))
  const [draft, setDraft] = useState(draftOf(search))
  const [startFrom, setStartFrom] = useState(dateOf(search.startFrom))
  const [startTo, setStartTo] = useState(dateOf(search.startTo))

  // Once the URL's filters change, such as on going back, the fields show them. Sorting
  // keeps what's chosen, and not yet applied. The form isn't remounted, with a `key`, since
  // that would take the focus from the button that was pressed.
  const applied = JSON.stringify({ ...search, sort: undefined })
  const [shown, setShown] = useState(applied)
  if (applied !== shown) {
    setShown(applied)
    setTier(tierOf(search))
    setDraft(draftOf(search))
    setStartFrom(dateOf(search.startFrom))
    setStartTo(dateOf(search.startTo))
  }

  // Clears what's chosen too, when none of it has been applied.
  function clear() {
    setTier(ANY)
    setDraft(ANY)
    setStartFrom(null)
    setStartTo(null)
    onSearchChange(parseListSearch({ sort: search.sort }))
  }

  return (
    <Form
      aria-label={intl.formatMessage({
        id: 'businessItems.filters.label',
        defaultMessage: 'Filters',
      })}
      className="flex w-full flex-col items-start gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        onSearchChange(
          parseListSearch({
            sort: search.sort,
            tier,
            draft: draft === ANY ? undefined : draft === ONLY_DRAFTS,
            startFrom: startFrom?.toString(),
            startTo: startTo?.toString(),
          }),
        )
      }}
    >
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <RadioGroup
          orientation="horizontal"
          value={tier}
          onChange={setTier}
          options={[
            {
              value: ANY,
              label: intl.formatMessage({
                id: 'businessItems.filters.anyTier',
                defaultMessage: 'Any',
              }),
            },
            ...TIERS.map((value) => ({ value, label: value })),
          ]}
          label={intl.formatMessage({
            id: 'businessItems.tier.label',
            defaultMessage: 'Tier',
          })}
        />
        <RadioGroup
          orientation="horizontal"
          value={draft}
          onChange={setDraft}
          options={[
            {
              value: ANY,
              label: intl.formatMessage({
                id: 'businessItems.filters.withDrafts',
                defaultMessage: 'Include',
              }),
            },
            {
              value: ONLY_DRAFTS,
              label: intl.formatMessage({
                id: 'businessItems.filters.onlyDrafts',
                defaultMessage: 'Only drafts',
              }),
            },
            {
              value: NOT_DRAFTS,
              label: intl.formatMessage({
                id: 'businessItems.filters.notDrafts',
                defaultMessage: 'Leave out',
              }),
            },
          ]}
          label={intl.formatMessage({
            id: 'businessItems.filters.drafts',
            defaultMessage: 'Drafts',
          })}
        />
        <div>
          <DateTimeField
            granularity="day"
            value={startFrom}
            onChange={setStartFrom}
            label={intl.formatMessage({
              id: 'businessItems.filters.startFrom',
              defaultMessage: 'Starts on or after',
            })}
          />
        </div>
        <div>
          <DateTimeField
            granularity="day"
            value={startTo}
            onChange={setStartTo}
            label={intl.formatMessage({
              id: 'businessItems.filters.startTo',
              defaultMessage: 'Starts on or before',
            })}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="outline">
          {intl.formatMessage({
            id: 'businessItems.filters.apply',
            defaultMessage: 'Apply filters',
          })}
        </Button>
        <Button variant="ghost" onPress={clear}>
          <ClearIcon />
          {intl.formatMessage({
            id: 'businessItems.filters.clear',
            defaultMessage: 'Clear filters',
          })}
        </Button>
      </div>
    </Form>
  )
}

function tierOf({ tier }: BusinessItemListSearch): string {
  return tier ?? ANY
}

function draftOf({ draft }: BusinessItemListSearch): string {
  return draft === undefined ? ANY : String(draft)
}

function dateOf(day: string | undefined): CalendarDate | null {
  return day === undefined ? null : parseDate(day)
}
