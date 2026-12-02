import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { BUILDING_ENTRANCE_2_ID, BUILDING_ENTRANCE_ID } from '../../services/routeService'
import type { Room } from '../../types/room'
import NavigationPanel from '../NavigationPanel'

it('previews entrance and room start options and clears on leave, blur or selection', async () => {
  const room: Room = {
    id: 'LC3-F2-R201',
    code: 'LC3-201',
    roomNumber: '201',
    nameThai: 'ห้องบรรยาย',
    building: 'LC3',
    floor: 2,
    category: 'lecture_room',
    coordinates: { x: 310, y: 220 },
    aliases: [],
    landmarks: [],
  }
  const onHoverLocation = vi.fn()
  const onChangeFrom = vi.fn()
  const user = userEvent.setup()
  render(
    <NavigationPanel
      rooms={[room]}
      fromId={BUILDING_ENTRANCE_ID}
      destination={undefined}
      routeState={{ status: 'idle', route: null, reason: null, error: null, retry: vi.fn() }}
      currentFloor={1}
      onFloorChange={vi.fn()}
      onClose={vi.fn()}
      onChangeFrom={onChangeFrom}
      onHoverLocation={onHoverLocation}
    />,
  )
  const field = screen.getByRole('textbox', { name: 'จุดเริ่มต้น' })
  await user.click(field)
  const options = screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })
  const entrance = within(options).getByRole('button', { name: /ทางเข้าอาคาร 2/ })
  await user.hover(entrance)
  expect(onHoverLocation).toHaveBeenLastCalledWith(BUILDING_ENTRANCE_2_ID)
  await user.unhover(entrance)
  expect(onHoverLocation).toHaveBeenLastCalledWith(null)

  await user.type(field, '201')
  const roomOption = within(options).getByRole('button', { name: /ห้อง 201/ })
  fireEvent.focus(roomOption)
  expect(onHoverLocation).toHaveBeenLastCalledWith(room.id)
  fireEvent.blur(roomOption, { relatedTarget: field })
  expect(onHoverLocation).toHaveBeenLastCalledWith(null)
  await user.click(roomOption)
  expect(onChangeFrom).toHaveBeenCalledWith(room.id)
  expect(onHoverLocation).toHaveBeenLastCalledWith(null)
})
