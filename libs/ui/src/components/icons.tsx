import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  CircleUser,
  Columns3,
  EllipsisVertical,
  EyeOff,
  FilePenLine,
  House,
  ListFilter,
  ListRestart,
  LogOut,
  Menu,
  MoveHorizontal,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'

// The product's icons, named for what they mean, rather than what they draw, so that
// changing a glyph, or the icon library, is a change here alone. Pages take icons only
// from here. Their props are the library's own, narrowed to `className`, so that no
// page comes to depend on a prop that only one library has.
//
// Most sit at the start of a button, a link, or a menu item, beside its text, which
// names the control for assistive technology, so the icon is hidden from it. A few sit
// at its end, such as the chevron of a button that expands a panel. `data-icon` is what
// the button's classes key on to even out its padding. One that stands alone, in an
// `IconButton`, or in a tag's remove button, is hidden too, since the button's label
// names it.

interface IconProps {
  className?: string
}

type Glyph = ComponentType<SVGProps<SVGSVGElement> & { 'data-icon'?: string }>

function inlineStart(Glyph: Glyph, name: string) {
  function Icon({ className }: IconProps) {
    return <Glyph data-icon="inline-start" aria-hidden className={className} />
  }
  Icon.displayName = name
  return Icon
}

function inlineEnd(Glyph: Glyph, name: string) {
  function Icon({ className }: IconProps) {
    return <Glyph data-icon="inline-end" aria-hidden className={className} />
  }
  Icon.displayName = name
  return Icon
}

function standalone(Glyph: Glyph, name: string) {
  function Icon({ className }: IconProps) {
    return <Glyph aria-hidden className={className} />
  }
  Icon.displayName = name
  return Icon
}

const AddIcon = inlineStart(Plus, 'AddIcon')
const EditIcon = inlineStart(Pencil, 'EditIcon')
const DeleteIcon = inlineStart(Trash2, 'DeleteIcon')
const TrashIcon = inlineStart(Trash2, 'TrashIcon')
const DraftsIcon = inlineStart(FilePenLine, 'DraftsIcon')
const RestoreIcon = inlineStart(RotateCcw, 'RestoreIcon')
const ClearIcon = inlineStart(X, 'ClearIcon')
const FiltersIcon = inlineStart(ListFilter, 'FiltersIcon')
const SignOutIcon = inlineStart(LogOut, 'SignOutIcon')
const HomeIcon = inlineStart(House, 'HomeIcon')
const BusinessItemsIcon = inlineStart(Package, 'BusinessItemsIcon')
const AccountIcon = inlineStart(CircleUser, 'AccountIcon')
const AccountSettingsIcon = inlineStart(Settings, 'AccountSettingsIcon')
const BackIcon = inlineStart(ChevronLeft, 'BackIcon')
const ColumnsIcon = inlineStart(Columns3, 'ColumnsIcon')
const ResetIcon = inlineStart(ListRestart, 'ResetIcon')
const SortAscendingIcon = inlineStart(ArrowUp, 'SortAscendingIcon')
const SortDescendingIcon = inlineStart(ArrowDown, 'SortDescendingIcon')
const ResizeIcon = inlineStart(MoveHorizontal, 'ResizeIcon')
const HideIcon = inlineStart(EyeOff, 'HideIcon')
const ExpandIcon = inlineEnd(ChevronDown, 'ExpandIcon')
const NavigationIcon = standalone(Menu, 'NavigationIcon')
const StandaloneEditIcon = standalone(Pencil, 'StandaloneEditIcon')
const RemoveIcon = standalone(X, 'RemoveIcon')
const ColumnActionsIcon = standalone(EllipsisVertical, 'ColumnActionsIcon')

export {
  AccountIcon,
  AccountSettingsIcon,
  AddIcon,
  BackIcon,
  BusinessItemsIcon,
  ClearIcon,
  ColumnActionsIcon,
  ColumnsIcon,
  DeleteIcon,
  DraftsIcon,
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
}
