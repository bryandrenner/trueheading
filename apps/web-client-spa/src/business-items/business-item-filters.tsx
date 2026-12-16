import { Button } from '@workspace/ui/components/button'
import {
  ClearIcon,
  ExpandIcon,
  FiltersIcon,
} from '@workspace/ui/components/icons'
import { DateTimeField } from '@workspace/ui/components/date-time-field'
import { RadioGroup } from '@workspace/ui/components/radio-group'
import { Tag, TagGroup } from '@workspace/ui/components/tag-group'
import { type CalendarDate, parseDate } from '@internationalized/date'
import { useRef, useState } from 'react'
import { Disclosure, DisclosurePanel, Form } from 'react-aria-components'
import { defineMessages, type IntlShape, useIntl } from 'react-intl'
import { TIERS } from './business-item-form.ts'
import {
  type AppliedFilter,
  appliedFilters,
  type BusinessItemListSearch,
  type FilterKind,
  parseListSearch,
  withoutFilter,
} from './business-item-list.ts'
import { businessItemMessages } from './business-item-messages.ts'

// What a group's choice of no filter submits.
const ANY = 'any'

/**
 * The list's filters, in a panel that starts collapsed, behind a toggle that shows how
 * many apply. Beside the toggle is a button that clears them all, then a tag for each
 * filter that applies, which removes it at once. The panel's filters apply together, once
 * the user says so, rather than as they type a date, and the panel closes too if they
 * say so. Clearing or removing them keeps the sort.
 */
export function BusinessItemFilters({
  search,
  onSearchChange,
}: {
  search: BusinessItemListSearch
  onSearchChange: (search: BusinessItemListSearch) => void
}) {
  const intl = useIntl()
  const toggle = useRef<HTMLButtonElement>(null)
  const applyAndClose = useRef<HTMLButtonElement>(null)
  const [isExpanded, setExpanded] = useState(false)
  const [tier, setTier] = useState(tierOf(search))
  const [startFrom, setStartFrom] = useState(dateOf(search.startFrom))
  const [startTo, setStartTo] = useState(dateOf(search.startTo))
  const filters = appliedFilters(search)
  const isChosen = tier !== ANY || startFrom !== null || startTo !== null

  // Once the URL's filters change, such as on going back, the fields show them. Sorting
  // keeps what's chosen, and not yet applied. The form isn't remounted, with a `key`, since
  // that would take the focus from the button that was pressed.
  const applied = JSON.stringify({ ...search, sort: undefined })
  const [shown, setShown] = useState(applied)
  if (applied !== shown) {
    setShown(applied)
    setTier(tierOf(search))
    setStartFrom(dateOf(search.startFrom))
    setStartTo(dateOf(search.startTo))
  }

  // Clears what's chosen too, when none of it has been applied. The button goes, and
  // would take the focus with it.
  function clear() {
    setTier(ANY)
    setStartFrom(null)
    setStartTo(null)
    onSearchChange(parseListSearch({ sort: search.sort }))
    toggle.current?.focus()
  }

  function remove(kinds: FilterKind[]) {
    onSearchChange(kinds.reduce(withoutFilter, search))
    if (kinds.length === filters.length) {
      // The tags go with the last of them, which had the focus. React Aria moves it to
      // the next tag otherwise.
      toggle.current?.focus()
    }
  }

  return (
    <Disclosure
      isExpanded={isExpanded}
      onExpandedChange={setExpanded}
      className="w-full"
    >
      <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
        <Button ref={toggle} slot="trigger" variant="outline">
          <FiltersIcon />
          {intl.formatMessage({
            id: 'businessItems.filters.toggle',
            defaultMessage: 'Filters',
          })}
          {filters.length === 0 ? null : (
            <AppliedCount count={filters.length} />
          )}
          <ExpandIcon className="transition-transform group-aria-expanded/button:rotate-180" />
        </Button>
        {filters.length === 0 && !isChosen ? null : (
          <Button variant="outline" onPress={clear}>
            <ClearIcon />
            {intl.formatMessage({
              id: 'businessItems.filters.clear',
              defaultMessage: 'Clear filters',
            })}
          </Button>
        )}
        {filters.length === 0 ? null : (
          <TagGroup
            aria-label={intl.formatMessage({
              id: 'businessItems.filters.applied',
              defaultMessage: 'Applied filters',
            })}
            onRemove={(keys) => {
              remove(
                filters
                  .filter(({ kind }) => keys.has(kind))
                  .map(({ kind }) => kind),
              )
            }}
          >
            {filters.map((filter) => (
              <Tag key={filter.kind} id={filter.kind}>
                {appliedFilterLabel(intl, filter)}
              </Tag>
            ))}
          </TagGroup>
        )}
      </div>
      {/* Its box is inside it, since React Aria hides it with `hidden="until-found"`,
          which keeps the panel's own border and padding. */}
      <DisclosurePanel>
        <Form
          aria-label={intl.formatMessage({
            id: 'businessItems.filters.label',
            defaultMessage: 'Filters',
          })}
          className="mt-3 flex w-full flex-col items-start gap-4 rounded-lg border border-border p-4"
          onSubmit={(event) => {
            event.preventDefault()
            onSearchChange(
              parseListSearch({
                sort: search.sort,
                tier,
                startFrom: startFrom?.toString(),
                startTo: startTo?.toString(),
              }),
            )
            // Apply keeps the panel open, so that the user can try others. Both buttons
            // submit, so that the form checks its fields either way.
            const { nativeEvent } = event
            if (
              nativeEvent instanceof SubmitEvent &&
              nativeEvent.submitter === applyAndClose.current
            ) {
              setExpanded(false)
              // The panel hides the button, which would take the focus with it.
              toggle.current?.focus()
            }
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
              label={intl.formatMessage(businessItemMessages.tier)}
            />
            <div>
              <DateTimeField
                granularity="day"
                value={startFrom}
                onChange={setStartFrom}
                label={intl.formatMessage(filterMessages.startFrom)}
              />
            </div>
            <div>
              <DateTimeField
                granularity="day"
                value={startTo}
                onChange={setStartTo}
                label={intl.formatMessage(filterMessages.startTo)}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="outline">
              {intl.formatMessage({
                id: 'businessItems.filters.apply',
                defaultMessage: 'Apply',
              })}
            </Button>
            <Button ref={applyAndClose} type="submit">
              {intl.formatMessage({
                id: 'businessItems.filters.applyAndClose',
                defaultMessage: 'Apply and close',
              })}
            </Button>
          </div>
        </Form>
      </DisclosurePanel>
    </Disclosure>
  )
}

// Shown on the toggle, and named in it for assistive technology, as "Filters (2 applied)".
function AppliedCount({ count }: { count: number }) {
  const intl = useIntl()
  return (
    <>
      <span
        aria-hidden
        className="rounded-full bg-primary px-1.5 text-xs leading-5 text-primary-foreground"
      >
        {intl.formatNumber(count)}
      </span>{' '}
      <span className="sr-only">
        {intl.formatMessage(
          {
            id: 'businessItems.filters.appliedCount',
            defaultMessage: '({count, number} applied)',
          },
          { count },
        )}
      </span>
    </>
  )
}

// Each date filter's label, which its field and its tag share.
const filterMessages = defineMessages({
  startFrom: {
    id: 'businessItems.filters.startFrom',
    defaultMessage: 'Starts on or after',
  },
  startTo: {
    id: 'businessItems.filters.startTo',
    defaultMessage: 'Starts on or before',
  },
})

// Such as "Tier: B", or "Starts on or after: Jan 31, 2026".
function appliedFilterLabel(intl: IntlShape, filter: AppliedFilter): string {
  const label = (name: string, value: string) =>
    intl.formatMessage(
      {
        id: 'businessItems.filters.appliedFilter',
        defaultMessage: '{name}: {value}',
      },
      { name, value },
    )
  switch (filter.kind) {
    case 'tier':
      return label(intl.formatMessage(businessItemMessages.tier), filter.tier)
    case 'startFrom':
      return label(
        intl.formatMessage(filterMessages.startFrom),
        formatDay(intl, filter.day),
      )
    case 'startTo':
      return label(
        intl.formatMessage(filterMessages.startTo),
        formatDay(intl, filter.day),
      )
  }
}

// A day, as the search keeps it, formatted in UTC, so that no time zone moves it.
function formatDay(intl: IntlShape, day: string): string {
  return intl.formatDate(parseDate(day).toDate('UTC'), {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
}

function tierOf({ tier }: BusinessItemListSearch): string {
  return tier ?? ANY
}

function dateOf(day: string | undefined): CalendarDate | null {
  return day === undefined ? null : parseDate(day)
}
