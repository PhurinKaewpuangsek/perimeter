import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RoomMarkers from '../RoomMarkers'
import { getFloorConfig } from '../floorConfig'
import type { Room } from '../../../types/room'

const rooms: Room[] = [
  {
    id: 'LC3-F1-R101',
    code: 'LC3-101',
    nameThai: 'ห้อง 101',
    building: 'LC3',
    floor: 1,
    roomNumber: '101',
    category: 'lecture_room',
    coordinates: { x: 100, y: 200 },
    landmarks: [],
    aliases: [],
  },
  {
    id: 'LC3-F2-R201',
    code: 'LC3-201',
    nameThai: 'ห้อง 201',
    building: 'LC3',
    floor: 2,
    roomNumber: '201',
    category: 'lecture_room',
    coordinates: { x: 300, y: 400 },
    landmarks: [],
    aliases: [],
  },
]

describe('RoomMarkers', () => {
  it('only renders markers for rooms on the current floor', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'ห้อง 101' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ห้อง 201' })).not.toBeInTheDocument()
  })

  it('calls onSelectRoom with the same roomId whether the hit-layer or the badge is clicked', async () => {
    const user = userEvent.setup()
    const onSelectRoom = vi.fn()

    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={onSelectRoom}
      />
    )

    await user.click(screen.getByRole('button', { name: 'ห้อง 101' }))

    expect(onSelectRoom).toHaveBeenCalledTimes(1)
    expect(onSelectRoom).toHaveBeenCalledWith('LC3-F1-R101')
  })

  it('supports keyboard activation via Enter and Space', async () => {
    const user = userEvent.setup()
    const onSelectRoom = vi.fn()

    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={onSelectRoom}
      />
    )

    const marker = screen.getByRole('button', { name: 'ห้อง 101' })
    marker.focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')

    expect(onSelectRoom).toHaveBeenCalledTimes(2)
    expect(onSelectRoom).toHaveBeenCalledWith('LC3-F1-R101')
  })

  it('renders a selected halo only for the selected room', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
      />
    )

    const marker = screen.getByRole('button', { name: 'ห้อง 101' })
    expect(marker).toHaveAttribute('aria-pressed', 'true')
    expect(marker.querySelector('[data-testid="room-selected-halo"]')).not.toBeNull()
  })

  it('draws the route destination as a red pin, Google Maps style', () => {
    const { rerender } = render(
      <RoomMarkers
        rooms={[rooms[0]]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
      />
    )
    expect(screen.getByTestId('room-selected-pin').querySelector('path')).toHaveAttribute('fill', '#000000')

    rerender(
      <RoomMarkers
        rooms={[rooms[0]]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId="LC3-F1-R101"
        destinationRoomId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
      />
    )
    expect(screen.getByTestId('room-selected-pin').querySelector('path')).toHaveAttribute('fill', '#EA4335')
  })

  it('draws only the selected room as a pointed pin; every other room is a round badge', () => {
    render(
      <RoomMarkers
        rooms={[rooms[0], { ...rooms[0], id: 'LC3-F1-R102', nameThai: 'ห้อง 102', roomNumber: '102', coordinates: { x: 600, y: 400 } }]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.getAllByTestId('room-selected-pin')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'ห้อง 101' }).querySelector('[data-testid="room-badge"]')).toBeNull()
    expect(screen.getByRole('button', { name: 'ห้อง 102' }).querySelector('[data-testid="room-badge"]')).not.toBeNull()
  })

  it('does not render a halo when no room is selected', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.queryByTestId('room-selected-halo')).not.toBeInTheDocument()
  })

  it('shows the room number beside the badge, because students look for door numbers', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.getByText('101')).toBeInTheDocument()
    expect(screen.getByTestId('room-badge')).toBeInTheDocument()
  })

  it('labels a POI without a room number by its short name', () => {
    const toilet: Room = {
      ...rooms[0],
      id: 'LC3-F1-PLFTOILET',
      code: '',
      nameThai: 'ห้องน้ำหญิง (ฝั่งซ้าย)',
      roomNumber: '',
      category: 'toilet',
    }

    render(
      <RoomMarkers
        rooms={[toilet]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.getByText('ห้องน้ำหญิง')).toBeInTheDocument()
  })

  it('collapses a crowded lower-priority room to a dot that is still clickable', async () => {
    const user = userEvent.setup()
    const onSelectRoom = vi.fn()
    const office: Room = {
      ...rooms[0],
      id: 'LC3-F1-R101-OFFICE',
      nameThai: 'ห้องพักอาจารย์',
      roomNumber: '101/9',
      category: 'faculty_office',
      coordinates: { x: 104, y: 200 },
    }

    render(
      <RoomMarkers
        rooms={[rooms[0], office]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={onSelectRoom}
      />
    )

    expect(screen.getAllByTestId('room-badge')).toHaveLength(1)
    expect(screen.getAllByTestId('room-dot')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'ห้องพักอาจารย์' }))
    expect(onSelectRoom).toHaveBeenCalledWith('LC3-F1-R101-OFFICE')
  })

  it('scales markers about their own anchor on hover, so a badge cannot flee the cursor', () => {
    render(
      <RoomMarkers
        rooms={[rooms[0]]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    // SVG defaults to transform-box: view-box, where any origin keyword resolves
    // against the whole floor plan and slides the marker out from under the pointer.
    expect(screen.getByTestId('room-badge').style.transformOrigin).toBe('0px 0px')
  })

  it('draws separate man and woman pictograms for the two restrooms', () => {
    const restroom = (id: string, nameThai: string, x: number): Room => ({
      ...rooms[0],
      id,
      code: '',
      nameThai,
      roomNumber: '',
      category: 'toilet',
      coordinates: { x, y: 200 },
    })

    render(
      <RoomMarkers
        rooms={[restroom('M', 'ห้องน้ำชาย (ฝั่งซ้าย)', 100), restroom('F', 'ห้องน้ำหญิง (ฝั่งซ้าย)', 400)]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
      />
    )

    expect(screen.getByTestId('icon-restroom-male')).toBeInTheDocument()
    expect(screen.getByTestId('icon-restroom-female')).toBeInTheDocument()
  })

  it('shows "ปิดชั่วคราว" on a room staff closed, in grey, and names it for screen readers (#147)', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
        closedRoomIds={new Set(['LC3-F1-R101'])}
      />
    )

    const marker = screen.getByRole('button', { name: 'ห้อง 101 (ปิดชั่วคราว)' })
    expect(marker).toHaveAttribute('data-closed', 'true')
    expect(marker).toHaveTextContent('101 (ปิดชั่วคราว)')
    expect(marker.querySelector('circle[fill="#757575"]')).not.toBeNull()
  })

  it('keeps the closed status on the selected pin', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
        closedRoomIds={new Set(['LC3-F1-R101'])}
      />
    )

    expect(screen.getByRole('button', { name: 'ห้อง 101 (ปิดชั่วคราว)', pressed: true })).toHaveTextContent(
      '101 (ปิดชั่วคราว)',
    )
  })

  it('shows open rooms as before', () => {
    render(
      <RoomMarkers
        rooms={rooms}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        onSelectRoom={vi.fn()}
        closedRoomIds={new Set(['LC3-F2-R201'])}
      />
    )

    const marker = screen.getByRole('button', { name: 'ห้อง 101' })
    expect(marker).not.toHaveAttribute('data-closed')
    expect(marker).not.toHaveTextContent('ปิดชั่วคราว')
  })

  it('promotes the hovered room pin on top and dims sibling markers (#228)', () => {
    render(
      <RoomMarkers
        rooms={[
          rooms[0],
          {
            ...rooms[0],
            id: 'LC3-F1-R102',
            code: 'LC3-102',
            roomNumber: '102',
            nameThai: 'ห้อง 102',
            coordinates: { x: 400, y: 200 },
          },
        ]}
        currentFloor={1}
        floorConfig={getFloorConfig(1)}
        selectedRoomId={null}
        hoveredLocationId="LC3-F1-R101"
        onSelectRoom={vi.fn()}
      />
    )

    const hoveredPin = screen.getByTestId('room-hovered-pin')
    expect(hoveredPin).toHaveTextContent('101')
    expect(hoveredPin.querySelector('.map2d-hover-ring')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'ห้อง 102' })).toHaveAttribute('opacity', '0.42')
  })
})
