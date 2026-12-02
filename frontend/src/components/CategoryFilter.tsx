import { CATEGORY_FILTERS, DEFAULT_CATEGORY_KEY } from '../services/filterRooms.ts'
import CategoryPinIcon from './CategoryPinIcon.tsx'

interface CategoryFilterProps {
  value: string
  onChange: (categoryKey: string) => void
}

/** Room-category chips: the active one is the black primary pill, the rest are grey tertiary pills. */
export default function CategoryFilter({ value, onChange }: CategoryFilterProps) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="กรองตามประเภทห้อง">
      {CATEGORY_FILTERS.map((option) => {
        const isActive = option.key === value
        const hasPinIcon = option.key !== DEFAULT_CATEGORY_KEY

        return (
          <button
            key={option.key}
            type="button"
            onClick={() => onChange(option.key)}
            aria-pressed={isActive}
            className={`btn btn-sm ${hasPinIcon ? 'pl-1.5 pr-3' : ''} ${
              isActive ? 'btn-primary' : 'btn-tertiary'
            }`}
          >
            {hasPinIcon && <CategoryPinIcon category={option.key} className={isActive ? 'ring-2 ring-white' : ''} />}
            <span>{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
