import { createElement } from 'react'
import type { Icon } from '@phosphor-icons/react'
import { getCategoryPinColor } from '../services/roomDisplay'
import { getCategoryIcon } from './categoryIcon'

type CategoryPinIconProps = {
  size?: 'sm' | 'md'
  className?: string
} & (
  | { category: string; roomName?: string; icon?: never }
  | { category?: never; roomName?: never; icon: Icon }
)

/**
 * Circular category pin glyph matching the 2D/3D map markers: category pin colour background
 * with the white filled category icon inside.
 */
export default function CategoryPinIcon({
  category,
  roomName,
  icon,
  size = 'sm',
  className = '',
}: CategoryPinIconProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="category-pin-icon"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-ink text-white ${
        size === 'md' ? 'h-6 w-6' : 'h-5 w-5'
      } ${className}`}
      style={category === undefined ? undefined : { backgroundColor: getCategoryPinColor(category) }}
    >
      {createElement(icon ?? getCategoryIcon(category ?? '', roomName), {
        size: size === 'md' ? 13 : 11,
        weight: 'fill',
        color: 'white',
        'aria-hidden': true,
      })}
    </span>
  )
}
