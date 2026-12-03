import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { BackIcon, TrashIcon } from './icons.tsx'
import { Link } from './link.tsx'

const meta = {
  component: Link,
  args: { children: 'Trash' },
} satisfies Meta<typeof Link>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = { args: { href: '#trash' } }

const TRASH_WITH_ITS_ICON = (
  <>
    <TrashIcon />
    Trash
  </>
)

export const WithAnIcon: Story = {
  args: { href: '#trash', children: TRASH_WITH_ITS_ICON },
}

// As a page's back link, above its heading, names the page that it goes to.
export const Back: Story = {
  args: {
    href: '#items',
    children: (
      <>
        <BackIcon />
        Business items
      </>
    ),
  },
}

// Named by its text alone, since its icon is hidden from assistive technology. Without
// an `href`, so that following it doesn't take the story's frame away from the test.
export const FollowedWithTheKeyboard: Story = {
  args: { children: TRASH_WITH_ITS_ICON, onPress: fn() },
  play: async ({ args, canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Trash' })

    await expect(link.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    await userEvent.tab()
    await expect(link).toHaveFocus()
    await userEvent.keyboard('{Enter}')

    await expect(args.onPress).toHaveBeenCalledOnce()
  },
}
