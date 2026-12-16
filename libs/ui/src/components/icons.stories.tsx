import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { Button } from './button.tsx'
import { IconButton } from './icon-button.tsx'
import {
  AccountIcon,
  AccountSettingsIcon,
  AddIcon,
  BackIcon,
  BusinessItemsIcon,
  ClearIcon,
  ColumnActionsIcon,
  ColumnsIcon,
  DeleteIcon,
  EditIcon,
  ExpandIcon,
  FiltersIcon,
  HideIcon,
  HomeIcon,
  NavigationIcon,
  RemoveIcon,
  ResetIcon,
  ResizeIcon,
  RestoreIcon,
  SignOutIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  StandaloneEditIcon,
  TrashIcon,
} from './icons.tsx'
import { Link } from './link.tsx'

// Each icon as it's used: at the start of a button or a link, beside the text that names
// it, or alone in an icon button, whose label names it.
const meta = {
  component: Button,
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button>
        <AddIcon />
        Add an item
      </Button>
      <Button>
        <EditIcon />
        Edit
      </Button>
      <Button variant="destructive">
        <DeleteIcon />
        Delete
      </Button>
      <Button variant="outline">
        <TrashIcon />
        Trash
      </Button>
      <Button>
        <RestoreIcon />
        Restore
      </Button>
      <Button variant="outline">
        <FiltersIcon />
        Filters
        <ExpandIcon />
      </Button>
      <Button variant="ghost">
        <ClearIcon />
        Clear filters
      </Button>
      <Button variant="outline">
        <SignOutIcon />
        Sign out
      </Button>
      <Button variant="ghost">
        <HomeIcon />
        Home
      </Button>
      <Button variant="ghost">
        <BusinessItemsIcon />
        Business items
      </Button>
      <Button variant="ghost">
        <AccountIcon />
        Ada
      </Button>
      <Button variant="ghost">
        <AccountSettingsIcon />
        Account settings
      </Button>
      <Button variant="outline">
        <ColumnsIcon />
        Columns
        <ExpandIcon />
      </Button>
      <Button variant="outline">
        <ResetIcon />
        Reset table
      </Button>
      <Button variant="ghost">
        <SortAscendingIcon />
        Sort ascending
      </Button>
      <Button variant="ghost">
        <SortDescendingIcon />
        Sort descending
      </Button>
      <Button variant="ghost">
        <ResizeIcon />
        Resize
      </Button>
      <Button variant="ghost">
        <HideIcon />
        Hide column
      </Button>
      <Link href="#items">
        <BackIcon />
        Business items
      </Link>
      <IconButton aria-label="Show navigation">
        <NavigationIcon />
      </IconButton>
      <IconButton aria-label="Edit display name">
        <StandaloneEditIcon />
      </IconButton>
      <IconButton aria-label="Remove Tier: B">
        <RemoveIcon />
      </IconButton>
      <IconButton aria-label="Name column actions" size="icon-xs">
        <ColumnActionsIcon />
      </IconButton>
    </div>
  ),
} satisfies Meta<typeof Button>

export default meta

type Story = StoryObj<typeof meta>

export const InButtons: Story = {
  // Hidden from assistive technology, so that a screen reader reads only the text.
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Delete' })

    await expect(button.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  },
}
