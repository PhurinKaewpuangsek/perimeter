import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import CategoryBadge from '../CategoryBadge'
import CategoryFilter from '../CategoryFilter'
import { CATEGORY_FILTERS } from '../../services/filterRooms'
import { getCategoryPinColor } from '../../services/roomDisplay'

describe('CategoryBadge & CategoryPinIcon', () => {
  it('renders the category label paired with the matching pin-colored icon', () => {
    render(<CategoryBadge category="lecture_room" name="ห้องบรรยายเรียนรวม" />)
    expect(screen.getByText('ห้องบรรยาย')).toBeInTheDocument()

    const icon = screen.getByTestId('category-pin-icon')
    expect(icon).toHaveStyle({ backgroundColor: getCategoryPinColor('lecture_room') })
    expect(icon.querySelector('svg')).toBeInTheDocument()
  })

  it('uses distinct male and female restroom icons when room name specifies gender', () => {
    const { container, rerender } = render(<CategoryBadge category="toilet" name="ห้องน้ำชาย (ฝั่งซ้าย)" />)
    const maleSvg = container.querySelector('[data-testid="category-pin-icon"] svg')?.innerHTML

    rerender(<CategoryBadge category="toilet" name="ห้องน้ำหญิง (ฝั่งขวา)" />)
    const femaleSvg = container.querySelector('[data-testid="category-pin-icon"] svg')?.innerHTML

    expect(maleSvg).toBeTruthy()
    expect(femaleSvg).toBeTruthy()
    expect(maleSvg).not.toBe(femaleSvg)
  })
})

describe('CategoryFilter', () => {
  it('renders a pin icon for every category filter except "all"', () => {
    render(<CategoryFilter value="all" onChange={vi.fn()} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(CATEGORY_FILTERS.length)

    const allBtn = screen.getByRole('button', { name: 'ทั้งหมด' })
    expect(within(allBtn).queryByTestId('category-pin-icon')).not.toBeInTheDocument()

    for (const option of CATEGORY_FILTERS.filter((opt) => opt.key !== 'all')) {
      const btn = screen.getByRole('button', { name: option.label })
      const icon = within(btn).getByTestId('category-pin-icon')
      expect(icon).toHaveStyle({ backgroundColor: getCategoryPinColor(option.key) })
    }
  })
})
