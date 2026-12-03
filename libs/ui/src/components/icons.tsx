import { LogOut, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'

// The product's icons, named for what they mean, rather than what they draw, so that
// changing a glyph, or the icon library, is a change here alone. Pages take icons only
// from here. Their props are the library's own, narrowed to `className`, so that no
// page comes to depend on a prop that only one library has.
//
// Each sits at the start of a button or a link button, beside its text, which names
// the control for assistive technology, so the icon is hidden from it. `data-icon`
// is what the button's classes key on to even out its padding.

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

const AddIcon = inlineStart(Plus, 'AddIcon')
const EditIcon = inlineStart(Pencil, 'EditIcon')
const DeleteIcon = inlineStart(Trash2, 'DeleteIcon')
const TrashIcon = inlineStart(Trash2, 'TrashIcon')
const RestoreIcon = inlineStart(RotateCcw, 'RestoreIcon')
const ClearIcon = inlineStart(X, 'ClearIcon')
const SignOutIcon = inlineStart(LogOut, 'SignOutIcon')

export {
  AddIcon,
  ClearIcon,
  DeleteIcon,
  EditIcon,
  RestoreIcon,
  SignOutIcon,
  TrashIcon,
}
