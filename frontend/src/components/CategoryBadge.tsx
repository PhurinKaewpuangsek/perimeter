import { getCategoryLabel } from '../services/roomDisplay'
import CategoryPinIcon from './CategoryPinIcon'

/**
 * Room-category label as a neutral chip paired with the circular pin glyph used on the
 * floor plan so category colour is always backed by a matching icon and label.
 */
export default function CategoryBadge({
  category,
  name,
  className = '',
}: {
  category: string
  /** Room name, used to distinguish the restroom glyph. */
  name?: string
  className?: string
}) {
  return (
    <span className={`chip w-fit py-0.5 pl-1 pr-2.5 text-ink ${className}`}>
      <CategoryPinIcon category={category} roomName={name} size="sm" />
      <span>{getCategoryLabel(category)}</span>
    </span>
  )
}
