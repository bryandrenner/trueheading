import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, userEvent, within } from 'storybook/test'
import { Tag, TagGroup } from './tag-group.tsx'

const FILTERS = [
  { id: 'tier', label: 'Tier: B' },
  { id: 'startFrom', label: 'Starts on or after: Jan 31, 2026' },
  { id: 'startTo', label: 'Starts on or before: Feb 28, 2026' },
]

// The filters that a list applies, each of which removing takes away.
function AppliedFilters() {
  const [filters, setFilters] = useState(FILTERS)
  return (
    <TagGroup
      aria-label="Applied filters"
      onRemove={(keys) => {
        setFilters(filters.filter(({ id }) => !keys.has(id)))
      }}
    >
      {filters.map(({ id, label }) => (
        <Tag key={id} id={id}>
          {label}
        </Tag>
      ))}
    </TagGroup>
  )
}

// Each story renders its own tags, so `children` is only what the type requires.
const meta = {
  component: TagGroup,
  args: { 'aria-label': 'Applied filters', children: null },
  render: () => <AppliedFilters />,
} satisfies Meta<typeof TagGroup>

export default meta

type Story = StoryObj<typeof meta>

export const Removable: Story = {}

export const NotRemovable: Story = {
  render: () => (
    <TagGroup aria-label="Tiers">
      <Tag id="a">A</Tag>
      <Tag id="b">B</Tag>
    </TagGroup>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryAllByRole('button', { name: /^Remove/ }),
    ).toHaveLength(0)
  },
}

export const RemovedByItsButton: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove Tier: B' }),
    )

    await expect(canvas.queryByText('Tier: B')).not.toBeInTheDocument()
    await expect(canvas.getAllByRole('row')).toHaveLength(2)
  },
}

export const RemovedWithTheKeyboard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    await userEvent.tab()
    await expect(canvas.getByRole('row', { name: 'Tier: B' })).toHaveFocus()
    await userEvent.keyboard('{Delete}')

    await expect(canvas.queryByText('Tier: B')).not.toBeInTheDocument()
    await expect(
      canvas.getByRole('row', { name: 'Starts on or after: Jan 31, 2026' }),
    ).toHaveFocus()
  },
}
