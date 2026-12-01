import { createElement, useMemo } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Room } from '../../types/room'
import type { FloorConfig } from './floorConfig'
import { useTransformScale } from './useTransformScale'
import { getCategoryIcon } from '../categoryIcon'
import { getCategoryPinColor } from '../../services/roomDisplay'
import {
  DOT_LABEL_FONT_SIZE,
  DOT_RADIUS,
  LABEL_FONT_SIZE,
  LABEL_GAP,
  SELECTED_PIN_HEAD_Y,
  SELECTED_PIN_WIDTH,
  CLOSED_MARKER_STATUS,
  CLOSED_PIN_COLOR,
  getMarkerText,
  layoutMarkers,
} from '../../services/markerLayout'
import type { LabelSide } from '../../services/markerLayout'
import { PIN_RED, PIN_RED_DARK } from './routeGlyphs'
import { BUILDING_ENTRANCES } from '../../services/routeService'

export interface RoomMarkersProps {
  rooms: Room[]
  currentFloor: number
  floorConfig: FloorConfig
  selectedRoomId: string | null
  hoveredRoomId?: string | null
  onSelectRoom: (roomId: string) => void
  /** Rooms staff have closed right now (#147): grey pin and "ปิดชั่วคราว" beside it. */
  closedRoomIds?: ReadonlySet<string>
  /** Route destination: its pin is drawn as the red destination pin (Google Maps style). */
  destinationRoomId?: string | null
}

const NO_CLOSED_ROOMS: ReadonlySet<string> = new Set()

/**
 * Hover growth has to scale about the marker itself. SVG elements default to
 * `transform-box: view-box`, so a Tailwind origin class (origin-bottom, or the default
 * centre) resolves against the whole floor plan and the marker slides away from the
 * pointer — which drops the hover, snaps it back, and makes the marker flee the cursor.
 * Local (0,0) is the badge and dot centre, because the parent `g` translates there.
 */
const HOVER_ORIGIN = { transformOrigin: '0px 0px' } as const

/** Screen-px radius of the invisible tap target around a dot. */
const DOT_HIT_RADIUS = 11

const BADGE_ICON_SIZE = 12
const POI_PIN_HALF_WIDTH = 12

/**
 * Google Maps POI pin path for room badges:
 * Outer white pin body: width 24px, height 26.2px, top circle radius 12,
 * smooth horizontal tangent at rounded bottom tip (0, 14.2).
 */
const POI_BADGE_PATH =
  'M 0 14.2 C -3 14.2 -12 7 -12 0 A 12 12 0 1 1 12 0 C 12 7 3 14.2 0 14.2 Z'

/** Offset drop shadow (y + 1.3px) matching Google Maps POI elevation without CSS filter lag. */
const POI_SHADOW_PATH =
  'M 0 15.5 C -3 15.5 -12 8.3 -12 1.3 A 12 12 0 1 1 12 1.3 C 12 8.3 3 15.5 0 15.5 Z'

const POI_INNER_RADIUS = 9.2

/**
 * Selected pin: teardrop pin in the accent blue (#0000EE) with a darker blue dot.
 * Tip at (0, 0), head centred at (0, -23), radius 12.2, height 35.2.
 */
const SELECTED_PIN_PATH =
  'M 0 0 C -1 -4 -8.13 -10.55 -11.31 -18.43 A 12.2 12.2 0 1 1 11.31 -18.43 C 8.13 -10.55 1 -4 0 0 Z'

const SELECTED_PIN_COLOR = '#000000'
const SELECTED_PIN_BORDER_COLOR = '#000000'
const SELECTED_PIN_DOT_COLOR = '#FFFFFF'
const SELECTED_PIN_DOT_RADIUS = 4.4
const SELECTED_LABEL_COLOR = '#000000'

/** System font stack for SVG canvas labels to avoid rasterizing remote web fonts at 60 FPS */
const SVG_LABEL_FONT_FAMILY =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

function renderIcon(room: Room, x: number, y: number, size: number): ReactNode {
  return createElement(getCategoryIcon(room.category, room.nameThai), {
    x,
    y,
    size,
    color: 'white',
    weight: 'fill',
    'aria-hidden': true,
  })
}

/** Room number (or POI name) beside a marker, with a white halo so it reads over any fill. */
function MarkerLabel({
  text,
  side,
  offset,
  y,
  color,
  fontSize = LABEL_FONT_SIZE,
  bold = false,
}: {
  text: string
  side: LabelSide
  offset: number
  y: number
  color: string
  fontSize?: number
  bold?: boolean
}) {
  return (
    <text
      x={side === 'right' ? offset : -offset}
      y={y}
      dominantBaseline="central"
      textAnchor={side === 'right' ? 'start' : 'end'}
      fontSize={fontSize}
      fontWeight={bold ? 700 : 600}
      fill={color}
      stroke="white"
      strokeWidth={fontSize / 4}
      strokeLinejoin="round"
      paintOrder="stroke"
      style={{
        userSelect: 'none',
        fontFamily: SVG_LABEL_FONT_FAMILY,
      }}
    >
      {text}
    </text>
  )
}

function RoomMarkers({
  rooms,
  currentFloor,
  floorConfig,
  selectedRoomId,
  hoveredRoomId = null,
  onSelectRoom,
  closedRoomIds = NO_CLOSED_ROOMS,
  destinationRoomId = null,
}: RoomMarkersProps) {
  const scale = useTransformScale()
  const invScale = 1 / (scale || 1)
  // Re-run collision layout per 0.1 zoom step, not on every wheel frame.
  const layoutScale = Math.round((scale || 1) * 10) / 10

  const floorRooms = useMemo(
    () => rooms.filter((room) => room.floor === currentFloor),
    [rooms, currentFloor]
  )
  const layout = useMemo(
    () => layoutMarkers({ rooms: floorRooms, scale: layoutScale, selectedRoomId, closedRoomIds }),
    [floorRooms, layoutScale, selectedRoomId, closedRoomIds]
  )

  const hoveredRoom =
    hoveredRoomId && hoveredRoomId !== selectedRoomId
      ? floorRooms.find((room) => room.id === hoveredRoomId)
      : undefined
  const hoveredEntrance =
    !hoveredRoom && hoveredRoomId
      ? BUILDING_ENTRANCES.find(
          (entrance) => entrance.id === hoveredRoomId && entrance.floor === currentFloor,
        )
      : undefined
  const isSelectedHovered = Boolean(hoveredRoomId && hoveredRoomId === selectedRoomId)
  const hasActiveHover = Boolean(hoveredRoom || hoveredEntrance || isSelectedHovered)

  const dots = floorRooms.filter(
    (room) =>
      room.id !== selectedRoomId &&
      room.id !== hoveredRoom?.id &&
      layout.get(room.id)?.mode === 'dot',
  )
  const badges = floorRooms.filter(
    (room) =>
      room.id !== selectedRoomId &&
      room.id !== hoveredRoom?.id &&
      layout.get(room.id)?.mode === 'badge',
  )
  const selected = floorRooms.filter((room) => room.id === selectedRoomId)

  const isClosed = (room: Room) => closedRoomIds.has(room.id)
  const pinColor = (room: Room) => (isClosed(room) ? CLOSED_PIN_COLOR : getCategoryPinColor(room.category))
  const markerText = (room: Room) => getMarkerText(room, isClosed(room))

  const interactiveProps = (room: Room, isSelected: boolean) => ({
    role: 'button',
    tabIndex: 0,
    'aria-label': isClosed(room)
      ? `${room.nameThai || room.code || room.id} (${CLOSED_MARKER_STATUS})`
      : room.nameThai || room.code || room.id,
    'data-closed': isClosed(room) ? 'true' : undefined,
    'aria-pressed': isSelected,
    style: { cursor: 'pointer', pointerEvents: 'auto' as const },
    onClick: (event: MouseEvent) => {
      event.stopPropagation()
      onSelectRoom(room.id)
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        onSelectRoom(room.id)
      }
    },
  })

  return (
    <svg
      viewBox={`0 0 ${floorConfig.width} ${floorConfig.height}`}
      width={floorConfig.width}
      height={floorConfig.height}
      style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', overflow: 'visible' }}
    >
      {/* Paint order: dots → badges (with labels) → hovered → selected. The layout guarantees no
          label overlaps another marker, so labels never end up under a later one. */}
      {dots.map((room) => {
        const color = pinColor(room)
        const side = layout.get(room.id)?.label ?? null
        return (
          <g
            key={room.id}
            {...interactiveProps(room, false)}
            className="group transition-opacity duration-150"
            opacity={hasActiveHover ? 0.42 : 1}
            transform={`translate(${room.coordinates.x}, ${room.coordinates.y}) scale(${invScale})`}
          >
            <circle r={DOT_HIT_RADIUS} fill="transparent" />
            <circle
              data-testid="room-dot"
              r={DOT_RADIUS}
              fill={color}
              stroke="white"
              strokeWidth={1.5}
              className="transition-transform duration-150 group-hover:scale-150"
              style={HOVER_ORIGIN}
            />
            {side && (
              <MarkerLabel
                text={markerText(room)}
                side={side}
                offset={DOT_RADIUS + LABEL_GAP}
                y={0}
                color={color}
                fontSize={DOT_LABEL_FONT_SIZE}
              />
            )}
          </g>
        )
      })}

      {badges.map((room) => {
        const color = pinColor(room)
        const side = layout.get(room.id)?.label ?? null
        return (
          <g
            key={room.id}
            {...interactiveProps(room, false)}
            className="group transition-opacity duration-150"
            opacity={hasActiveHover ? 0.42 : 1}
            transform={`translate(${room.coordinates.x}, ${room.coordinates.y}) scale(${invScale})`}
          >
            <g
              data-testid="room-badge"
              className="transition-transform duration-150 group-hover:scale-110"
              style={HOVER_ORIGIN}
            >
              {/* Simulated drop shadow matching Google Maps POI elevation */}
              <path d={POI_SHADOW_PATH} fill="#000000" fillOpacity={0.16} />
              {/* Google Maps POI white teardrop body */}
              <path d={POI_BADGE_PATH} fill="white" />
              {/* Concentric colored disc */}
              <circle r={POI_INNER_RADIUS} fill={color} />
              {renderIcon(room, -BADGE_ICON_SIZE / 2, -BADGE_ICON_SIZE / 2, BADGE_ICON_SIZE)}
            </g>
            {side && (
              <MarkerLabel
                text={markerText(room)}
                side={side}
                offset={POI_PIN_HALF_WIDTH + LABEL_GAP}
                y={0}
                color={color}
              />
            )}
          </g>
        )
      })}

      {hoveredRoom && (() => {
        const color = pinColor(hoveredRoom)
        const side = layout.get(hoveredRoom.id)?.label ?? 'right'
        return (
          <g
            key={`hover-${hoveredRoom.id}`}
            data-testid="room-hovered-pin"
            {...interactiveProps(hoveredRoom, false)}
            transform={`translate(${hoveredRoom.coordinates.x}, ${hoveredRoom.coordinates.y}) scale(${invScale})`}
          >
            <circle
              className="map2d-hover-ring"
              cx={0}
              cy={10}
              r={10}
              fill="rgba(0,0,0,0.12)"
              stroke="#000000"
              strokeWidth={2}
            />
            <g transform="scale(1.22)" style={HOVER_ORIGIN}>
              <path d={POI_SHADOW_PATH} fill="#000000" fillOpacity={0.28} />
              <path d={POI_BADGE_PATH} fill="#000000" stroke="#ffffff" strokeWidth={1.5} />
              <circle r={POI_INNER_RADIUS} fill={color} stroke="#ffffff" strokeWidth={1.2} />
              {renderIcon(hoveredRoom, -BADGE_ICON_SIZE / 2, -BADGE_ICON_SIZE / 2, BADGE_ICON_SIZE)}
            </g>
            <MarkerLabel
              text={markerText(hoveredRoom)}
              side={side}
              offset={POI_PIN_HALF_WIDTH * 1.22 + LABEL_GAP + 2}
              y={0}
              color={SELECTED_LABEL_COLOR}
              bold
            />
          </g>
        )
      })()}

      {hoveredEntrance && (
        <g
          key={`hover-${hoveredEntrance.id}`}
          data-testid="room-hovered-pin"
          aria-label={hoveredEntrance.label}
          style={{ pointerEvents: 'none' }}
          transform={`translate(${hoveredEntrance.coordinates.x}, ${hoveredEntrance.coordinates.y}) scale(${invScale})`}
        >
          <circle
            className="map2d-hover-ring"
            cx={0}
            cy={0}
            r={12}
            fill="rgba(0,0,0,0.12)"
            stroke="#000000"
            strokeWidth={2}
          />
          <circle r={11} fill="#000000" stroke="#ffffff" strokeWidth={2} />
          <circle r={4.2} fill="#ffffff" />
          <MarkerLabel
            text={hoveredEntrance.label}
            side="right"
            offset={16}
            y={0}
            color={SELECTED_LABEL_COLOR}
            bold
          />
        </g>
      )}

      {selected.map((room) => {
        const side = layout.get(room.id)?.label ?? 'right'
        const isDestination = room.id === destinationRoomId
        return (
          <g
            key={room.id}
            {...interactiveProps(room, true)}
            transform={`translate(${room.coordinates.x}, ${room.coordinates.y}) scale(${invScale})`}
          >
            {isSelectedHovered && (
              <circle
                data-testid="room-hovered-pin"
                className="map2d-hover-ring"
                cx={0}
                cy={0}
                r={12}
                fill="rgba(0,0,0,0.12)"
                stroke="#000000"
                strokeWidth={2}
              />
            )}
            {/* Elliptical ground shadow under the pin tip */}
            <ellipse
              data-testid="room-selected-halo"
              cx={0}
              cy={1.5}
              rx={5}
              ry={2}
              fill="#000000"
              fillOpacity={0.22}
            />
            <g
              data-testid="room-selected-pin"
              className="animate-pin-drop"
              style={{ filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.22))' }}
            >
              <path
                d={SELECTED_PIN_PATH}
                fill={isDestination ? PIN_RED : SELECTED_PIN_COLOR}
                stroke={isDestination ? PIN_RED_DARK : SELECTED_PIN_BORDER_COLOR}
                strokeWidth={0.8}
                strokeLinejoin="round"
              />
              <circle
                cx={0}
                cy={-SELECTED_PIN_HEAD_Y}
                r={SELECTED_PIN_DOT_RADIUS}
                fill={isDestination ? PIN_RED_DARK : SELECTED_PIN_DOT_COLOR}
              />
            </g>
            <MarkerLabel
              text={markerText(room)}
              side={side}
              offset={SELECTED_PIN_WIDTH / 2 + LABEL_GAP}
              y={-SELECTED_PIN_HEAD_Y}
              color={SELECTED_LABEL_COLOR}
              bold
            />
          </g>
        )
      })}
    </svg>
  )
}

export default RoomMarkers
