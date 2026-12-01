import { createElement } from 'react'
import { getCategoryPinColor } from '../services/roomDisplay'
import { getCategoryIcon } from './categoryIcon'

export interface CategoryPinIconProps {
  category: string
  name?: string
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Circular category pin glyph matching the 2D/3D map markers: category pin colour background
 * with the white filled category icon inside.
 */
export default function CategoryPinIcon({
  category,
  name,
  size = 'sm',
  className = '',
}: CategoryPinIconProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="category-pin-icon"
      className={`inline-flex shrink-0 items-center justify-center rounded-full text-white ${
        size === 'md' ? 'h-6 w-6' : 'h-5 w-5'
      } ${className}`}
      style={{ backgroundColor: getCategoryPinColor(category) }}
    >
      {createElement(getCategoryIcon(category, name), {
        size: size === 'md' ? 13 : 11,
        weight: 'fill',
        color: 'white',
        'aria-hidden': true,
      })}
    </span>
  )
}
