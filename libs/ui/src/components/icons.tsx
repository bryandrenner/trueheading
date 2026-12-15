import {
  ChevronLeft,
  CircleUser,
  FilePenLine,
  House,
  LogOut,
  Menu,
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
// names the control for assistive technology, so the icon is hidden from it.
// `data-icon` is what the button's classes key on to even out its padding. One that
// stands alone, in an `IconButton`, is hidden too, since the button's `aria-label`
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
const SignOutIcon = inlineStart(LogOut, 'SignOutIcon')
const HomeIcon = inlineStart(House, 'HomeIcon')
const BusinessItemsIcon = inlineStart(Package, 'BusinessItemsIcon')
const AccountIcon = inlineStart(CircleUser, 'AccountIcon')
const AccountSettingsIcon = inlineStart(Settings, 'AccountSettingsIcon')
const BackIcon = inlineStart(ChevronLeft, 'BackIcon')
const NavigationIcon = standalone(Menu, 'NavigationIcon')
const StandaloneEditIcon = standalone(Pencil, 'StandaloneEditIcon')

export {
  AccountIcon,
  AccountSettingsIcon,
  AddIcon,
  BackIcon,
  BusinessItemsIcon,
  ClearIcon,
  DeleteIcon,
  DraftsIcon,
  EditIcon,
  HomeIcon,
  NavigationIcon,
  RestoreIcon,
  SignOutIcon,
  StandaloneEditIcon,
  TrashIcon,
}
