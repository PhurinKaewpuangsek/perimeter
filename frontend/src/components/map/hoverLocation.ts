import { BUILDING_ENTRANCES } from '../../services/routeService'
import type { Room } from '../../types/room'

/** Let the pointer settle before moving the camera. Marker highlights appear immediately. */
export const HOVER_PAN_DELAY_MS = 150

export function findHoverLocation(id: string, rooms: Room[]) {
  return rooms.find((room) => room.id === id) ?? BUILDING_ENTRANCES.find((entrance) => entrance.id === id)
}
