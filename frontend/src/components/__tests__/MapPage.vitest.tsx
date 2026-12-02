import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PinsContext, defaultContextValue } from '../../hooks/usePins'
import { MODAL_OVERLAY_Z, rootZIndex } from '../../test/stacking'
import type { Room } from '../../types/room'
import type { ScheduleSlot } from '../../types/schedule'
import type { PinnedSchedule } from '../../types/pin'
import type { UseRouteResult } from '../../hooks/useRoute'
import type { FoundRoute } from '../../types/route'
import type { Graph } from '../../types/graph'

const room = (id: string, code: string, x: number, y: number, category = 'lecture_room'): Room => ({
  id,
  code,
  roomNumber: code.slice(code.indexOf('-') + 1),
  nameThai: 'ห้องบรรยายเรียนรวม',
  building: 'LC3',
  floor: 1,
  category,
  coordinates: { x, y },
  aliases: [code],
  landmarks: [],
})

const ROOMS: Room[] = [
  room('LC3-F1-R105', 'LC3-105', 318, 148),
  room('LC3-F1-R103', 'LC3-103', 320, 180),
  room('LC3-F1-R121', 'LC3-121', 408, 531),
  room('LC3-F1-R122', 'LC3-122', 408, 458),
  room('LC3-F1-R201', 'LC3-201', 440, 400, 'laboratory'),
  room('LC3-F1-WC1', 'LC3-WC1', 200, 300, 'toilet'),
]

const slot = (roomCode: string, dayOfWeek: string): ScheduleSlot => ({
  roomCode,
  eventCode: 'CS102',
  eventName: 'CS 102',
  dayOfWeek,
  startTime: '11:00',
  endTime: '12:30',
  eventType: 'class',
})

const SCHEDULES: ScheduleSlot[] = [
  slot('LC3-121', 'TUE'),
  slot('LC3-121', 'THU'),
  slot('LC3-122', 'TUE'),
  slot('LC3-122', 'THU'),
]
let schedulesForTest = SCHEDULES

vi.mock('../../hooks/useRooms', () => ({
  useRooms: () => ({ rooms: ROOMS, loading: false, error: null, reload: vi.fn() }),
}))
vi.mock('../../hooks/useSchedules', () => ({
  useSchedules: () => ({ schedules: schedulesForTest, loading: false, error: null, reload: vi.fn() }),
}))
vi.mock('../../hooks/useRoomSchedules', () => ({
  useRoomSchedules: (roomCode: string | undefined) => ({
    schedules: roomCode ? schedulesForTest.filter((schedule) => schedule.roomCode === roomCode) : [],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
const graphState = vi.hoisted(() => ({
  graph: null as Graph | null,
  error: null as Error | null,
  reload: vi.fn(async () => {}),
}))
vi.mock('../../hooks/useGraph', () => ({
  useGraph: () => ({ graph: graphState.graph, loading: false, error: graphState.error, reload: graphState.reload }),
}))
vi.mock('../../hooks/usePreloadImages', () => ({
  usePreloadImages: () => true,
}))

const IDLE_ROUTE: UseRouteResult = { status: 'idle', route: null, reason: null, error: null, retry: () => {} }
// What useRoute returns once both points are set; each test sets it. `routeCalls` records
// the (from, to) MapPage asks for.
let routeForTest: UseRouteResult = IDLE_ROUTE
const routeCalls: [string | null, string | null][] = []
vi.mock('../../hooks/useRoute', () => ({
  useRoute: (from: string | null, to: string | null) => {
    routeCalls.push([from, to])
    return from && to ? routeForTest : IDLE_ROUTE
  },
}))

const { default: MapPage } = await import('../MapPage')

/** Make useIsDesktop() report a phone-width viewport (< 640px). */
function mockViewport(isDesktop: boolean, hasFinePointer = isDesktop) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches:
      query === '(pointer: fine)'
        ? hasFinePointer
        : query.includes('pointer: coarse') || query.includes('hover: none')
        ? !isDesktop
        : isDesktop,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

/**
 * jsdom does not load Tailwind, so the browser's pointer-events inheritance has to be
 * resolved from the class names: the nearest ancestor that sets pointer-events wins.
 */
function effectivePointerEvents(el: Element): 'auto' | 'none' {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const classes = node.classList
    if (classes.contains('pointer-events-auto')) return 'auto'
    if (classes.contains('pointer-events-none')) return 'none'
  }
  return 'auto'
}

function renderMap(path = '/map') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MapPage />
    </MemoryRouter>
  )
}

const originalMatchMedia = window.matchMedia

describe('MapPage course search (issue #91)', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    schedulesForTest = SCHEDULES
  })

  it('shows only the selected room timetable, with pin and Google Calendar actions', async () => {
    schedulesForTest = [
      { ...slot('LC3-121', 'MON'), eventCode: 'ROOM-121' },
      { ...slot('LC3-122', 'TUE'), eventCode: 'ROOM-122' },
    ]
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121&q=ROOM')

    const user = userEvent.setup()
    const summaryBtn = screen.getByTestId('compact-week-summary-btn')
    expect(summaryBtn).toBeInTheDocument()
    await user.click(summaryBtn)
    expect(screen.getAllByText('ROOM-121')[0]).toBeInTheDocument()
    expect(screen.queryByText('ROOM-122')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'บันทึกในตารางของฉัน' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'เพิ่ม ROOM-121 ลง Google Calendar' })    ).toHaveAttribute(
      'href',
      expect.stringContaining('calendar.google.com/calendar/render'),
    )
    expect(screen.getByRole('textbox')).toHaveValue('ROOM')
  })

  it('shows lecture, lab, and other schedule types in the class timetable tab (BUG-01)', () => {
    schedulesForTest = [
      { ...slot('LC3-121', 'MON'), eventCode: 'LEC-101', startTime: '09:00', endTime: '10:30', eventType: 'lecture' },
      { ...slot('LC3-121', 'MON'), eventCode: 'LAB-102', startTime: '11:00', endTime: '12:30', eventType: 'lab' },
      { ...slot('LC3-121', 'MON'), eventCode: 'EVT-103', eventName: 'Orientation', startTime: '13:00', endTime: '14:30', eventType: 'other' },
      { ...slot('LC3-121', 'MON'), eventCode: 'EXM-104', startTime: '15:00', endTime: '16:30', eventType: 'exam', eventDate: '2026-10-26' },
    ]
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121')

    expect(screen.getByRole('button', { name: 'รายสัปดาห์' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ตารางสอบ\s*\(1\)/ })).toBeInTheDocument()
    expect(screen.getByText('LEC-101')).toBeInTheDocument()
    expect(screen.getByText('LAB-102')).toBeInTheDocument()
    // An activity without a date repeats weekly, so it stays on the rail, shown by its name.
    expect(screen.getByText('Orientation')).toBeInTheDocument()
    expect(screen.queryByText('EVT-103')).not.toBeInTheDocument()
    expect(screen.queryByText('EXM-104')).not.toBeInTheDocument()
  })

  it('the empty sidebar offers example searches that fill the search box', async () => {
    mockViewport(true)
    const user = userEvent.setup()
    renderMap()
    const examples = screen.getByRole('list', { name: 'ตัวอย่างการค้นหา' })
    for (const button of within(examples).getAllByRole('button')) {
      expect(within(button).getByTestId('category-pin-icon').querySelector('svg')).toBeInTheDocument()
    }
    await user.click(within(examples).getByRole('button', { name: /ES357/ }))
    expect(screen.getByRole('textbox', { name: 'ค้นหาห้อง' })).toHaveValue('ES357')
  })

  describe('an activity in the room timetable can be opened for details (#198)', () => {
    const ACTIVITY: ScheduleSlot = {
      ...slot('LC3-121', 'WED'),
      eventCode: 'ACT-DS01',
      eventName: 'Data Science Workshop',
      startTime: '13:00',
      endTime: '15:00',
      eventType: 'other',
      eventDate: '2026-10-28',
    }
    afterEach(() => {
      schedulesForTest = SCHEDULES
    })

    afterEach(() => vi.useRealTimers())

    it('shows it by name on its own date in the room week', () => {
      // Monday 26 October 2026; the workshop is on Wednesday 28 October.
      vi.useFakeTimers({ now: new Date('2026-10-26T08:00:00'), toFake: ['Date'] })
      schedulesForTest = [ACTIVITY, { ...slot('LC3-121', 'MON'), eventCode: 'CS101' }]
      mockViewport(true)
      renderMap('/map?room=LC3-F1-R121')

      const rail = screen.getByTestId('compact-week-summary-btn')
      expect(rail).toHaveTextContent('Data Science Workshop')
      expect(rail).not.toHaveTextContent('ACT-DS01')
    })

    it('shows it only in its own week', async () => {
      vi.useFakeTimers({ now: new Date('2026-10-20T08:00:00'), toFake: ['Date'] })
      schedulesForTest = [ACTIVITY]
      mockViewport(true)
      const user = userEvent.setup()
      renderMap('/map?room=LC3-F1-R121')

      const rail = screen.getByTestId('compact-week-summary-btn')
      expect(rail).not.toHaveTextContent('Data Science Workshop')
      await user.click(screen.getByRole('button', { name: 'สัปดาห์หน้า' }))
      expect(rail).toHaveTextContent('Data Science Workshop')
    })

    it('opens the room on the week of a reminder it was opened from', async () => {
      vi.useFakeTimers({ now: new Date('2026-11-18T08:00:00'), toFake: ['Date'] })
      const later = { ...ACTIVITY, eventDate: '2026-12-02' }
      schedulesForTest = [later]
      mockViewport(true)
      const user = userEvent.setup()
      render(
        <PinsContext.Provider
          value={{ ...defaultContextValue, pins: [{ ...later, userId: 'u1', pinKey: 'p1', scheduleSlot: 's1' }] }}
        >
          <MemoryRouter initialEntries={['/map']}>
            <MapPage />
          </MemoryRouter>
        </PinsContext.Provider>,
      )

      const reminders = screen.getByRole('region', { name: 'ถัดไปในตารางของฉัน' })
      await user.click(within(reminders).getByRole('button', { name: /Data Science Workshop/ }))
      expect(screen.getByText('30 พ.ย. – 6 ธ.ค. 2569')).toBeInTheDocument()
      expect(screen.getByTestId('compact-week-summary-btn')).toHaveTextContent('Data Science Workshop')
    })
  })

  it('filters search results by room category', async () => {
    mockViewport(true)
    const user = userEvent.setup()
    renderMap()

    await user.click(screen.getByRole('button', { name: 'แสดงตัวกรอง' }))
    await user.click(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' }))

    const results = screen.getAllByRole('button', { name: /ดูห้อง/ })
    expect(results.map((button) => within(button).getByText(/^LC3-/).textContent)).toEqual([
      'LC3-201',
    ])
    expect(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('on mobile, choosing a result collapses the category filter so the map is visible', async () => {
    mockViewport(false)
    const user = userEvent.setup()
    renderMap()

    await user.click(screen.getByRole('button', { name: 'แสดงตัวกรอง' }))
    await user.click(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' }))
    await user.click(screen.getAllByRole('button', { name: /ดูห้อง/ })[0])

    expect(screen.getByRole('button', { name: 'แสดงตัวกรอง' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ซ่อนตัวกรอง' })).not.toBeInTheDocument()
  })

  it('on mobile, the search placeholder says course codes can be searched too (#193)', () => {
    mockViewport(false)
    renderMap()
    expect(screen.getByRole('textbox', { name: 'ค้นหาห้อง' })).toHaveAttribute(
      'placeholder',
      'ค้นหาห้องหรือรหัสวิชา เช่น 116, ES357'
    )
  })

  it('on desktop, choosing a result keeps the sidebar filter open', async () => {
    mockViewport(true)
    const user = userEvent.setup()
    renderMap()

    await user.click(screen.getByRole('button', { name: 'แสดงตัวกรอง' }))
    await user.click(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' }))
    await user.click(screen.getAllByRole('button', { name: /ดูห้อง/ })[0])

    expect(screen.queryByRole('button', { name: 'แสดงตัวกรอง' })).not.toBeInTheDocument()
  })

  describe.each([
    ['mobile', false],
    ['desktop', true],
  ])('%s layout', (_layout, isDesktop) => {
    beforeEach(() => mockViewport(isDesktop))

    it('lists only rooms that have CS102 and every result can receive taps', async () => {
      const user = userEvent.setup()
      renderMap()

      await user.type(screen.getByRole('textbox'), 'CS102')

      const results = screen.getAllByRole('button', { name: /ดูห้อง/ })
      expect(results.map((b) => within(b).getByText(/^LC3-/).textContent)).toEqual([
        'LC3-121',
        'LC3-122',
      ])
      for (const result of results) {
        // A result that inherits pointer-events: none lets the tap fall through to
        // the map, which then pins whatever room is underneath instead.
        expect(effectivePointerEvents(result)).toBe('auto')
      }
    })

    it('choosing a result pins that room, replacing the previously pinned one', async () => {
      const user = userEvent.setup()
      renderMap('/map?room=LC3-F1-R105')

      await user.clear(screen.getByRole('textbox'))
      await user.type(screen.getByRole('textbox'), 'CS102')
      const target = screen
        .getAllByRole('button', { name: /ดูห้อง/ })
        .find((b) => within(b).queryByText('LC3-122'))!
      await user.click(target)

      const pinned = document.querySelectorAll('[role="button"][aria-pressed="true"]')
      expect(pinned).toHaveLength(1)
      expect(pinned[0]).toHaveTextContent('122')
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('122')
    })
  })

  it('mobile backdrop catches taps so they cannot select a room pin underneath', async () => {
    mockViewport(false)
    const user = userEvent.setup()
    renderMap()

    await user.type(screen.getByRole('textbox'), 'CS102')

    expect(effectivePointerEvents(screen.getByTestId('mobile-search-backdrop'))).toBe('auto')
    expect(effectivePointerEvents(screen.getByTestId('mobile-search-results'))).toBe('auto')
    // The search box must stay usable above the backdrop.
    expect(effectivePointerEvents(screen.getByRole('textbox'))).toBe('auto')
  })

  it('shows exam dates once and renders announcement fallback only when eventDate is absent', async () => {
    schedulesForTest = [
      {
        ...slot('LC3-103', 'MON'),
        eventCode: 'EXAM-A',
        eventName: 'Exam A',
        eventType: 'exam',
        // Far in the future so it is upcoming whenever the test runs.
        eventDate: '2099-05-18',
      },
      {
        ...slot('LC3-103', 'MON'),
        eventCode: 'EXAM-B',
        eventName: 'Exam B',
        eventType: 'exam',
      },
    ]
    const user = userEvent.setup()
    renderMap('/map?room=LC3-F1-R103')

    await user.click(screen.getByRole('button', { name: /ตารางสอบ/ }))

    // Dated exam shows its date once, in the group header (not again on the row)
    expect(screen.queryAllByText(/18 พฤษภาคม/)).toHaveLength(1)
    expect(screen.queryByText(/วันสอบ:/)).not.toBeInTheDocument()

    // Undated exam should display fallback
    expect(screen.getByText(/date to be announced/)).toBeInTheDocument()
  })

  describe('MapPage navigation and clear/dismiss behavior (issue #99)', () => {
    describe.each([
      ['mobile', false],
      ['desktop', true],
    ])('%s layout', (_layout, isDesktop) => {
      beforeEach(() => mockViewport(isDesktop))

      it('renders top bar with back-to-home link pointing to /map', () => {
        renderMap()
        const backToHome = screen.getByTestId('back-to-home')
        expect(backToHome).toBeInTheDocument()
        expect(backToHome).toHaveAttribute('href', '/map')
      })

      it('renders My Schedule placeholder slot', () => {
        renderMap()
        const placeholder = screen.getByTestId('my-schedule-placeholder')
        expect(placeholder).toBeInTheDocument()
        expect(placeholder).toHaveTextContent(/my schedule/i)
      })

      it('renders login entry visible and pointing to /login', () => {
        renderMap()
        const loginLink = screen.getByTestId('login-link')
        expect(loginLink).toBeInTheDocument()
        expect(loginLink).toHaveAttribute('href', '/login')
      })

      it('clears the selected room when clicking close (X)', async () => {
        const user = userEvent.setup()
        renderMap('/map?room=LC3-F1-R105&q=CS102')

        expect(screen.getByRole('textbox')).toHaveValue('CS102')
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')

        await user.click(screen.getByRole('button', { name: 'ปิดรายละเอียดห้อง' }))

        expect(screen.getByRole('textbox')).toHaveValue('CS102')
        expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
        expect(document.querySelectorAll('[role="button"][aria-pressed="true"]')).toHaveLength(0)
      })

      it('resets search, selection, route and URL when clicking the logo (#224)', async () => {
        const user = userEvent.setup()
        const router = createMemoryRouter([{ path: '/map', element: <MapPage /> }], {
          initialEntries: ['/map?room=LC3-F1-R105&q=CS102'],
        })
        render(<RouterProvider router={router} />)

        expect(screen.getByRole('textbox')).toHaveValue('CS102')
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')

        await user.click(screen.getByRole('button', { name: 'นำทางมาที่นี่' }))
        expect(screen.getByRole('button', { name: 'ล้างเส้นทาง' })).toBeInTheDocument()

        // Click the top-left Perimeter logo
        const logo = screen.getByTestId('back-to-home')
        expect(logo).toHaveAttribute('href', '/map')
        await user.click(logo)

        expect(screen.getByRole('textbox')).toHaveValue('')
        expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'ล้างเส้นทาง' })).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: '1st Floor' })).toHaveAttribute('aria-pressed', 'true')
        expect(router.state.location).toMatchObject({ pathname: '/map', search: '' })
      })

      it('restores floor one and the default 2D camera from the logo', async () => {
        const user = userEvent.setup()
        renderMap()
        const switchTo2D = screen.queryByRole('button', { name: 'แผนที่ 2D' })
        if (switchTo2D) await user.click(switchTo2D)
        const content = screen.getByTestId('map-background').closest<HTMLElement>('.react-transform-component')
        expect(content).not.toBeNull()
        const initialTransform = content?.style.transform

        const floorTwo = screen.getByRole('button', { name: '2nd Floor' })
        await user.click(floorTwo)
        expect(floorTwo).toHaveAttribute('aria-pressed', 'true')
        await user.click(screen.getByRole('button', { name: 'ขยายแผนที่' }))
        await waitFor(() => expect(content?.style.transform).not.toBe(initialTransform))

        await user.click(screen.getByTestId('back-to-home'))
        expect(screen.getByRole('button', { name: '1st Floor' })).toHaveAttribute('aria-pressed', 'true')
        await waitFor(() => expect(content?.style.transform).toBe(initialTransform))
      })

      it('clears the applied category and closes the search filters from the logo', async () => {
        mockViewport(true)
        const user = userEvent.setup()
        renderMap()
        await user.click(screen.getByRole('button', { name: 'แสดงตัวกรอง' }))
        await user.click(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' }))
        expect(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' })).toHaveAttribute('aria-pressed', 'true')
        await user.click(screen.getByRole('button', { name: 'ซ่อนแผงด้านซ้าย' }))
        expect(screen.getByRole('button', { name: 'ขยายแผงด้านซ้าย' })).toBeInTheDocument()

        await user.click(screen.getByTestId('back-to-home'))
        expect(screen.getByRole('button', { name: 'ซ่อนแผงด้านซ้าย' })).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: 'แสดงตัวกรอง' }))
        expect(screen.getByRole('button', { name: 'ห้องปฏิบัติการ' })).toHaveAttribute('aria-pressed', 'false')
      })

      it('search bar clear (X) button empties query and dismisses search results', async () => {
        const user = userEvent.setup()
        renderMap()

        const input = screen.getByRole('textbox')
        await user.type(input, 'CS102')
        expect(input).toHaveValue('CS102')

        const clearBtn = screen.getByRole('button', { name: 'ล้างการค้นหา' })
        expect(clearBtn).toBeInTheDocument()

        await user.click(clearBtn)
        expect(input).toHaveValue('')
        expect(screen.queryByRole('button', { name: 'ล้างการค้นหา' })).not.toBeInTheDocument()
      })

      it('clearing search query via (X) does not change or lose the pinned room', async () => {
        const user = userEvent.setup()
        renderMap('/map?room=LC3-F1-R105')

        const input = screen.getByRole('textbox')
        await user.type(input, 'CS102')

        const clearBtn = screen.getByRole('button', { name: 'ล้างการค้นหา' })
        await user.click(clearBtn)

        expect(input).toHaveValue('')
        const pinned = document.querySelectorAll('[role="button"][aria-pressed="true"]')
        expect(pinned).toHaveLength(1)
        expect(pinned[0]).toHaveTextContent('105')
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')
      })

      it('clicking (X) on the room detail card immediately unpins the room without a secondary pinned banner', async () => {
        const user = userEvent.setup()
        renderMap('/map?room=LC3-F1-R105')

        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')
        expect(document.querySelectorAll('[role="button"][aria-pressed="true"]')).toHaveLength(1)

        await user.click(screen.getByRole('button', { name: 'ปิดรายละเอียดห้อง' }))

        expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
        expect(screen.queryByText('ปักหมุดอยู่')).not.toBeInTheDocument()
        expect(document.querySelectorAll('[role="button"][aria-pressed="true"]')).toHaveLength(0)
      })

      it('clicking the same room node on the map unpins it, and clicking another room switches the pin', async () => {
        const user = userEvent.setup()
        renderMap('/map?room=LC3-F1-R105')

        const pinned105 = document.querySelector('[role="button"][aria-pressed="true"]') as HTMLElement
        expect(pinned105).toBeTruthy()
        expect(pinned105).toHaveTextContent('105')

        // Clicking the same room node unpins it
        await user.click(pinned105)
        expect(document.querySelectorAll('[role="button"][aria-pressed="true"]')).toHaveLength(0)
        expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()

        // Clicking another room node pins that room
        const marker121 = Array.from(document.querySelectorAll('svg [role="button"]')).find((el) =>
          el.textContent?.includes('121'),
        ) as HTMLElement
        await user.click(marker121)

        const pinnedAfter = document.querySelectorAll('[role="button"][aria-pressed="true"]')
        expect(pinnedAfter).toHaveLength(1)
        expect(pinnedAfter[0]).toHaveTextContent('121')
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('121')
      })

      it('clicking the map background keeps the room pinned and its detail card open', async () => {
        const user = userEvent.setup()
        renderMap('/map?room=LC3-F1-R105')

        await user.click(screen.getByTestId('map-background'))

        expect(document.querySelectorAll('[role="button"][aria-pressed="true"]')).toHaveLength(1)
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')
      })
    })

    it('mobile results panel can be dismissed via close button without losing selected room', async () => {
      mockViewport(false)
      const user = userEvent.setup()
      renderMap('/map?room=LC3-F1-R105')

      // Search for CS102
      await user.type(screen.getByRole('textbox'), 'CS102')
      expect(screen.getByTestId('mobile-search-results')).toBeInTheDocument()

      // Click "ปิด" button in search results panel
      const closeResultsBtn = within(screen.getByTestId('mobile-search-results')).getByRole('button', {
        name: 'ปิด',
      })
      await user.click(closeResultsBtn)

      // Search results dropdown is dismissed
      expect(screen.queryByTestId('mobile-search-results')).not.toBeInTheDocument()

      // The selected room remains pinned and its detail card returns
      const pinned = document.querySelectorAll('[role="button"][aria-pressed="true"]')
      expect(pinned).toHaveLength(1)
      expect(pinned[0]).toHaveTextContent('105')
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')
    })

    it('mobile results panel can be dismissed via backdrop click without losing selected room', async () => {
      mockViewport(false)
      const user = userEvent.setup()
      renderMap('/map?room=LC3-F1-R105')

      await user.type(screen.getByRole('textbox'), 'CS102')
      const backdrop = screen.getByTestId('mobile-search-backdrop')
      expect(backdrop).toBeInTheDocument()

      await user.click(backdrop)

      expect(screen.queryByTestId('mobile-search-results')).not.toBeInTheDocument()

      const pinned = document.querySelectorAll('[role="button"][aria-pressed="true"]')
      expect(pinned).toHaveLength(1)
      expect(pinned[0]).toHaveTextContent('105')
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('105')
    })
  })
})

describe('MapPage reminders and facilities', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    schedulesForTest = SCHEDULES
    vi.useRealTimers()
  })

  it('reminds the user what is next in their pinned schedule, and opens the room on tap', async () => {
    // Wednesday 18 November 2026, 09:00.
    vi.useFakeTimers({ now: new Date('2026-11-18T09:00:00'), toFake: ['Date'] })
    const pin = (overrides: Partial<PinnedSchedule>): PinnedSchedule => ({
      ...slot('LC3-121', 'MON'),
      userId: 'u1',
      pinKey: `pin#${overrides.eventCode}`,
      scheduleSlot: `slot#${overrides.eventCode}`,
      ...overrides,
    })
    const pins = [
      pin({ eventCode: 'CS101', dayOfWeek: 'MON', startTime: '11:00', endTime: '12:30', eventType: 'class' }),
      pin({
        eventCode: 'CS102',
        roomCode: 'LC3-122',
        eventType: 'exam',
        dayOfWeek: 'THU',
        eventDate: '2026-11-19',
        startTime: '09:00',
        endTime: '12:00',
      }),
      pin({
        eventCode: 'EV1',
        eventName: 'Open House',
        eventType: 'other',
        dayOfWeek: 'WED',
        eventDate: '2026-11-18',
        startTime: '08:00',
        endTime: '16:00',
      }),
      pin({ eventCode: 'OLD', eventType: 'exam', dayOfWeek: 'SUN', eventDate: '2026-11-01', startTime: '09:00', endTime: '12:00' }),
    ]
    mockViewport(true)
    const user = userEvent.setup()
    render(
      <PinsContext.Provider value={{ ...defaultContextValue, pins }}>
        <MemoryRouter initialEntries={['/map']}>
          <MapPage />
        </MemoryRouter>
      </PinsContext.Provider>,
    )

    const reminders = screen.getByRole('region', { name: 'ถัดไปในตารางของฉัน' })
    const rows = within(reminders).getAllByRole('listitem').map((row) => row.textContent ?? '')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('ตอนนี้ ถึง 16:00')
    expect(rows[0]).toContain('Open House')
    expect(rows[1]).toContain('พรุ่งนี้ 09:00–12:00')
    expect(rows[1]).toContain('CS102')
    expect(rows[2]).toContain('จ. 23 พ.ย. 2569 11:00–12:30')
    expect(reminders).not.toHaveTextContent('OLD')

    await user.click(within(reminders).getByRole('button', { name: /CS102/ }))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('122')
  })

  it('shows no reminders and no activity feed to someone with nothing pinned', () => {
    mockViewport(true)
    renderMap()
    expect(screen.queryByRole('region', { name: 'ถัดไปในตารางของฉัน' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'กิจกรรมที่กำลังจะมีขึ้น' })).not.toBeInTheDocument()
  })

  it('shows no class or exam timetable on a restroom card', () => {
    mockViewport(true)
    renderMap('/map?room=LC3-F1-WC1')
    expect(screen.queryByRole('group', { name: 'ประเภทตาราง' })).not.toBeInTheDocument()
    expect(screen.queryByText('ตารางการใช้ห้อง')).not.toBeInTheDocument()
  })
})

describe('MapPage layering with My Schedule open (issue #139)', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia
  })

  function renderMapWithDrawerOpen(path = '/map') {
    return render(
      <PinsContext.Provider value={{ ...defaultContextValue, isDrawerOpen: true }}>
        <MemoryRouter initialEntries={[path]}>
          <MapPage />
        </MemoryRouter>
      </PinsContext.Provider>
    )
  }

  it('on mobile, stacks map chrome < drawer < top bar < modals', async () => {
    mockViewport(false)
    const user = userEvent.setup()
    renderMapWithDrawerOpen('/map?room=LC3-F1-R105')
    const drawerZ = rootZIndex(screen.getByTestId('drawer-backdrop'))
    const topBarZ = rootZIndex(screen.getByTestId('map-top-bar'))

    // The room sheet unmounts once search results open, so check it first.
    const roomSheet = document.querySelector('[data-sheet-handle="true"]')
    expect(roomSheet).not.toBeNull()
    expect(rootZIndex(roomSheet!)).toBeLessThan(drawerZ)

    await user.type(screen.getByRole('textbox'), 'CS102')
    const mapChrome = [
      screen.getByRole('textbox'),

      screen.getByTestId('mobile-search-results'),
    ]

    for (const el of mapChrome) expect(rootZIndex(el)).toBeLessThan(drawerZ)
    // The search backdrop spans the whole screen but must not swallow taps on the top bar.
    expect(rootZIndex(screen.getByTestId('mobile-search-backdrop'))).toBeLessThan(topBarZ)
    // Header popovers (AccountMenu) open over the drawer, and modals still cover it.
    expect(drawerZ).toBeLessThan(topBarZ)
    expect(drawerZ).toBeLessThan(MODAL_OVERLAY_Z)
  })

  it('on desktop, hides the bottom dock so it cannot draw over the drawer', () => {
    mockViewport(true)
    renderMapWithDrawerOpen()

    expect(screen.getByTestId('drawer-backdrop')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'แถบควบคุมแผนที่' })).not.toBeInTheDocument()
  })
})

describe('MapPage navigation (issue #145)', () => {
  const FOUND: FoundRoute = {
    found: true,
    distance: 420,
    floors: [1, 2],
    path: [
      { nodeId: 'LC3_Junction_SM', floor: 1, x: 632, y: 484 },
      { nodeId: 'LC3_stair-2', floor: 1, x: 622, y: 270 },
      { nodeId: 'LC3_F2_stair-2', floor: 2, x: 529, y: 228 },
      { nodeId: 'LC3_121', floor: 2, x: 408, y: 531, locationId: 'LC3-F1-R121' },
    ],
    closuresAvoided: [],
  }
  const lastRouteCall = () => routeCalls[routeCalls.length - 1]

  beforeEach(() => {
    routeCalls.length = 0
    routeForTest = { ...IDLE_ROUTE, status: 'found', route: FOUND }
  })
  afterEach(() => {
    window.matchMedia = originalMatchMedia
    routeForTest = IDLE_ROUTE
    schedulesForTest = SCHEDULES
    graphState.graph = null
    graphState.error = null
  })

  async function startNavigation(path = '/map?room=LC3-F1-R121') {
    const user = userEvent.setup()
    renderMap(path)
    await user.click(screen.getByRole('button', { name: 'นำทางมาที่นี่' }))
    return user
  }

  it('asks for nothing until "นำทางมาที่นี่" is pressed', () => {
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121')
    expect(routeCalls.every(([, to]) => to === null)).toBe(true)
  })

  it('"นำทางมาที่นี่" routes from the building entrance and swaps the search for the navigation panel', async () => {
    mockViewport(true)
    await startNavigation()

    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
    const panel = screen.getByRole('region', { name: 'นำทาง' })
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ทางเข้าอาคาร 1')
    expect(within(panel).getByText('ห้อง 121')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'ค้นหาห้อง' })).not.toBeInTheDocument()
  })

  it('says which side of the building the entrance is on (#194)', async () => {
    mockViewport(true)
    await startNavigation()
    const steps = screen.getByRole('list', { name: 'ขั้นตอนเส้นทาง' })
    expect(within(steps).getByText('เริ่มที่ทางเข้าฝั่งทิศใต้ (ลานน้ำพุ)')).toBeInTheDocument()
    expect(screen.queryByTestId('arrival-hint')).not.toBeInTheDocument()
  })

  it('swaps origin and destination when the swap button is clicked', async () => {
    mockViewport(true)
    const user = await startNavigation()

    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
    const panel = screen.getByRole('region', { name: 'นำทาง' })
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ทางเข้าอาคาร 1')
    expect(within(panel).getByText('ห้อง 121')).toBeInTheDocument()

    // Click swap button
    const swapBtn = within(panel).getByRole('button', { name: 'สลับจุดเริ่มต้นและปลายทาง' })
    await user.click(swapBtn)

    // Route is now calculated in reverse: Room 121 -> Entrance 1
    expect(lastRouteCall()).toEqual(['LC3-F1-R121', 'LC3_Junction_SM'])
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ห้อง 121')
    expect(within(panel).getByText('ทางเข้าอาคาร 1')).toBeInTheDocument()

    // Click swap button again to restore
    await user.click(swapBtn)
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ทางเข้าอาคาร 1')
    expect(within(panel).getByText('ห้อง 121')).toBeInTheDocument()
  })

  it('starts navigation from a destination supplied by the public search link', () => {
    mockViewport(true)
    renderMap('/map?q=BAS350&navigate=LC3-F1-R103')

    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R103'])
    expect(screen.getByRole('region', { name: 'นำทาง' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'ค้นหาห้อง' })).not.toBeInTheDocument()
  })

  it('lists the floor legs with the stairs step, and a leg switches the map floor', async () => {
    mockViewport(true)
    const user = await startNavigation()

    const steps = within(screen.getByRole('list', { name: 'ขั้นตอนเส้นทาง' })).getAllByRole('button')
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining('เดินจากทางเข้าอาคาร 1 ไปที่บันได'),
      expect.stringContaining('เดินต่อไปยังห้อง 121'),
    ])
    expect(within(screen.getByRole('region', { name: 'นำทาง' })).getByText('ขึ้นบันไดไปชั้น 2')).toBeInTheDocument()
    expect(steps[0]).toHaveAttribute('aria-pressed', 'true')

    await user.click(steps[1])
    expect(steps[1]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says when the route goes around a closure', async () => {
    mockViewport(true)
    routeForTest = {
      ...routeForTest,
      route: { ...FOUND, closuresAvoided: [{ elementId: 'EDGE#A|B', reason: 'ปิดซ่อมทางเดิน' }] },
    }
    await startNavigation()
    expect(screen.getByText('เส้นทางนี้เลี่ยงจุดที่ปิดชั่วคราว')).toBeInTheDocument()
    expect(screen.getByText('ปิดซ่อมทางเดิน')).toBeInTheDocument()
  })

  it('searches a moved activity and routes to its current room around a closed walkway', async () => {
    mockViewport(true)
    schedulesForTest = [{
      ...slot('LC3-105', 'FRI'),
      eventCode: 'OPEN-HOUSE',
      eventName: 'Open House',
      eventType: 'other',
      eventDate: '2026-10-30',
    }]
    routeForTest = {
      ...routeForTest,
      route: {
        ...FOUND,
        path: [
          ...FOUND.path.slice(0, -1),
          { ...FOUND.path[FOUND.path.length - 1], nodeId: 'LC3_105', locationId: 'LC3-F1-R105' },
        ],
        closuresAvoided: [{ elementId: 'EDGE#A|B', reason: 'ปิดซ่อมทางเดิน' }],
      },
    }

    const user = userEvent.setup()
    renderMap()
    await user.type(screen.getByRole('textbox', { name: 'ค้นหาห้อง' }), 'Open House')

    const activityCard = screen.getByRole('region', { name: 'ผลการค้นหากิจกรรม' })
    expect(within(activityCard).getByText('Open House')).toBeInTheDocument()
    expect(within(activityCard).getByText('อาคาร LC3 ห้อง LC3-105 ชั้น 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'นำทางไปกิจกรรม Open House' }))

    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R105'])
    expect(screen.getByText('เส้นทางนี้เลี่ยงจุดที่ปิดชั่วคราว')).toBeInTheDocument()
    expect(screen.getByText('ปิดซ่อมทางเดิน')).toBeInTheDocument()
  })

  it('shows a closed destination reason and prevents activity navigation', async () => {
    mockViewport(true)
    schedulesForTest = [{
      ...slot('LC3-105', 'FRI'),
      eventCode: 'OPEN-HOUSE',
      eventName: 'Open House',
      eventType: 'other',
    }]
    graphState.graph = {
      graphId: 'LC3',
      nodes: [{
        elementId: 'NODE#LC3_105',
        nodeId: 'LC3_105',
        floor: 1,
        x: 0,
        y: 0,
        nodeType: 'room',
        locationId: 'LC3-F1-R105',
        closed: true,
        closedReason: 'ปรับปรุงห้อง',
      }],
      edges: [],
    }

    const user = userEvent.setup()
    renderMap()
    await user.type(screen.getByRole('textbox', { name: 'ค้นหาห้อง' }), 'Open House')

    expect(screen.getByText('ห้องนี้ปิดชั่วคราว')).toBeInTheDocument()
    expect(screen.getByText('เหตุผล: ปรับปรุงห้อง')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'นำทางไปกิจกรรม Open House' })).toBeDisabled()
    expect(routeCalls.every(([, to]) => to === null)).toBe(true)
  })

  it.each([
    ['NO_PATH', 'ไม่มีทางเดินไปยังปลายทางในขณะนี้'],
    ['DESTINATION_CLOSED', 'ปลายทางปิดชั่วคราว'],
    ['ORIGIN_CLOSED', 'จุดเริ่มต้นปิดชั่วคราว'],
    ['UNKNOWN_LOCATION', 'ไม่พบสถานที่นี้ในข้อมูลเส้นทาง'],
  ] as const)('explains %s instead of showing an empty map', async (reason, message) => {
    mockViewport(true)
    routeForTest = { ...IDLE_ROUTE, status: 'not-found', reason }
    await startNavigation()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  it('shows a request error with a retry button', async () => {
    mockViewport(true)
    const retry = vi.fn()
    routeForTest = { ...IDLE_ROUTE, status: 'error', error: new Error('คำนวณเส้นทางไม่สำเร็จ (500)'), retry }
    const user = await startNavigation()
    expect(screen.getByRole('alert')).toHaveTextContent('คำนวณเส้นทางไม่สำเร็จ (500)')
    await user.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('picks another start with the room search', async () => {
    mockViewport(true)
    const user = await startNavigation()

    await user.click(screen.getByRole('textbox', { name: 'จุดเริ่มต้น' }))
    await user.type(screen.getByRole('textbox', { name: 'จุดเริ่มต้น' }), '105')
    const options = within(screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).getAllByRole('button')
    // The entrance is always offered; the destination itself never is.
    expect(options[0]).toHaveTextContent('ทางเข้าอาคาร 1')
    expect(options[1]).toHaveTextContent('ทางเข้าอาคาร 2')
    expect(options.some((option) => option.textContent?.includes('ห้อง 121'))).toBe(false)

    await user.click(options.find((option) => option.textContent?.includes('ห้อง 105'))!)
    expect(lastRouteCall()).toEqual(['LC3-F1-R105', 'LC3-F1-R121'])
    expect(screen.getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ห้อง 105')
    expect(screen.queryByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).not.toBeInTheDocument()
  })

  it('picks entrance 2 as the starting point and routes from north bridge walkway', async () => {
    mockViewport(true)
    const user = await startNavigation()

    await user.click(screen.getByRole('textbox', { name: 'จุดเริ่มต้น' }))
    const options = within(screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).getAllByRole('button')
    const entrance2Option = options.find((opt) => opt.textContent?.includes('ทางเข้าอาคาร 2'))
    expect(entrance2Option).toBeDefined()

    await user.click(entrance2Option!)
    expect(lastRouteCall()).toEqual(['LC3_Junction_NM', 'LC3-F1-R121'])
    expect(screen.getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ทางเข้าอาคาร 2')
  })

  it('tapping a room on the map while navigating makes it the destination', async () => {
    mockViewport(true)
    const user = await startNavigation()
    // jsdom has no WebGL, so the map is the 2D fallback; R105 sits at (318, 148).
    const room105 = screen
      .getAllByRole('button', { name: 'ห้องบรรยายเรียนรวม' })
      .find((marker) => marker.getAttribute('transform')?.startsWith('translate(318, 148)'))
    await user.click(room105!)
    expect(lastRouteCall()?.[1]).toBe('LC3-F1-R105')
  })

  it('shows that the start field can be changed while it is the entrance (#191)', async () => {
    mockViewport(true)
    const user = await startNavigation()
    const panel = screen.getByRole('region', { name: 'นำทาง' })
    expect(within(panel).getByText(/แตะเพื่อเปลี่ยน/)).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'ไม่ได้อยู่ที่ทางเข้า? แตะเพื่อเลือกห้องที่คุณอยู่' }))
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveFocus()
    expect(within(panel).getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).toBeInTheDocument()
  })

  it('the next route starts from the last destination instead of the entrance (#191)', async () => {
    mockViewport(true)
    const user = await startNavigation()
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
    await user.click(screen.getByRole('button', { name: 'ล้างเส้นทาง' }))

    const room105 = screen
      .getAllByRole('button', { name: 'ห้องบรรยายเรียนรวม' })
      .find((marker) => marker.getAttribute('transform')?.startsWith('translate(318, 148)'))
    await user.click(room105!)
    await user.click(screen.getByRole('button', { name: 'นำทางมาที่นี่' }))

    expect(lastRouteCall()).toEqual(['LC3-F1-R121', 'LC3-F1-R105'])
    const panel = screen.getByRole('region', { name: 'นำทาง' })
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ห้อง 121')

    // The entrance is still one tap away, and the last destination is offered first.
    await user.click(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' }))
    const options = within(screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).getAllByRole('button')
    expect(options[0]).toHaveTextContent('ทางเข้าอาคาร 1')

    // After switching to the entrance, room 121 is offered first as the last destination.
    await user.click(options[0])
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R105'])
    await user.click(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' }))
    const reopened = within(screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })).getAllByRole('button')
    expect(reopened[0]).toHaveTextContent('ห้อง 121')
    expect(reopened[0]).toHaveTextContent('ปลายทางล่าสุด')
    expect(within(reopened[0]).getByTestId('category-pin-icon')).toHaveClass('h-6', 'w-6')

    await user.click(reopened[0])
    expect(lastRouteCall()).toEqual(['LC3-F1-R121', 'LC3-F1-R105'])
    expect(within(panel).getByRole('textbox', { name: 'จุดเริ่มต้น' })).toHaveValue('ห้อง 121')
  })

  it('"ล้างเส้นทาง" stops navigating and returns to the room details', async () => {
    mockViewport(true)
    const user = await startNavigation()
    await user.click(screen.getByRole('button', { name: 'ล้างเส้นทาง' }))

    expect(screen.queryByRole('region', { name: 'นำทาง' })).not.toBeInTheDocument()
    expect(lastRouteCall()).toEqual([null, null])
    expect(screen.getByRole('button', { name: 'นำทางมาที่นี่' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'ค้นหาห้อง' })).toBeInTheDocument()
  })

  it('on mobile, the navigation card replaces the search panel and room sheet, below the top bar', async () => {
    mockViewport(false)
    await startNavigation()

    const card = screen.getByTestId('mobile-navigation')
    expect(within(card).getByRole('region', { name: 'นำทาง' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'ค้นหาห้อง' })).not.toBeInTheDocument()
    expect(document.querySelector('[data-sheet-handle="true"]')).toBeNull()
    expect(effectivePointerEvents(card)).toBe('auto')
    expect(rootZIndex(card)).toBeLessThan(rootZIndex(screen.getByTestId('map-top-bar')))
  })

  it('highlights hovered entrance or room option in the NavigationPanel start dropdown (#228)', async () => {
    mockViewport(true)
    const user = await startNavigation()

    const fromInput = screen.getByRole('textbox', { name: 'จุดเริ่มต้น' })
    await user.click(fromInput)

    const startList = screen.getByRole('list', { name: 'ตัวเลือกจุดเริ่มต้น' })
    const entrance2Btn = within(startList).getByRole('button', { name: /ทางเข้าอาคาร 2/ })
    fireEvent.mouseEnter(entrance2Btn)
    expect(screen.getByTestId('room-hovered-pin')).toHaveTextContent('ทางเข้าอาคาร 2')

    fireEvent.mouseLeave(startList)
    expect(screen.queryByTestId('room-hovered-pin')).not.toBeInTheDocument()
  })

  it('on mobile, collapsing the navigation sheet keeps the route active and can be expanded back', async () => {
    mockViewport(false)
    const user = await startNavigation()

    const card = screen.getByTestId('mobile-navigation')
    expect(within(card).getByRole('region', { name: 'นำทาง' })).toBeInTheDocument()

    // Tap grab handle to collapse
    const handle = card.querySelector('[data-nav-handle="true"]') as HTMLElement
    expect(handle).not.toBeNull()
    await user.click(handle)

    // Route must NOT be cleared!
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
    expect(within(card).getByText('แตะเพื่อดูวิธีเดิน')).toBeInTheDocument()

    // Tap the collapsed card to expand it back
    await user.click(within(card).getByText('แตะเพื่อดูวิธีเดิน'))
    expect(within(card).getByRole('region', { name: 'นำทาง' })).toBeInTheDocument()
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])

    // Clicking "ล้างเส้นทาง" clears the route completely
    await user.click(within(card).getByRole('button', { name: 'ล้างเส้นทาง' }))
    expect(screen.queryByTestId('mobile-navigation')).not.toBeInTheDocument()
    expect(lastRouteCall()).toEqual([null, null])
  })

  it('on desktop, collapsing the sidebar keeps navigation active without floating room chips', async () => {
    mockViewport(true)
    const user = await startNavigation()

    // Collapse sidebar via TopBar's sidebar toggle button beside the logo
    const collapseBtn = screen.getByRole('button', { name: 'ซ่อนแผงด้านซ้าย' })
    await user.click(collapseBtn)

    // Route remains active!
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])

    // No floating chip saying "คลิกเพื่อดูข้อมูล"
    expect(screen.queryByText('คลิกเพื่อดูข้อมูล')).not.toBeInTheDocument()

    // Expand sidebar back via TopBar's toggle button
    const expandBtn = screen.getByRole('button', { name: 'ขยายแผงด้านซ้าย' })
    await user.click(expandBtn)
    expect(screen.getByRole('region', { name: 'นำทาง' })).toBeInTheDocument()
    expect(lastRouteCall()).toEqual(['LC3_Junction_SM', 'LC3-F1-R121'])
  })
})

describe('MapPage room closures (issue #147)', () => {
  const HOUR = 60 * 60 * 1000
  const roomNode = (locationId: string, closure: Partial<Graph['nodes'][number]>) => ({
    elementId: `NODE#${locationId}`,
    nodeId: locationId,
    floor: 1,
    x: 0,
    y: 0,
    nodeType: 'room',
    locationId,
    closed: false,
    ...closure,
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    graphState.graph = null
    graphState.error = null
    graphState.reload.mockClear()
    vi.useRealTimers()
  })

  it('says the closure status is unavailable when the graph fails to load, and retries', async () => {
    graphState.error = new Error('network')
    mockViewport(true)
    const user = userEvent.setup()
    renderMap('/map?room=LC3-F1-R121')

    expect(screen.getByText('ตรวจสอบสถานะปิดชั่วคราวไม่ได้ในขณะนี้')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }))
    expect(graphState.reload).toHaveBeenCalledTimes(1)
  })

  it('shows no unavailable notice once closures have loaded', () => {
    graphState.graph = { graphId: 'LC3', nodes: [], edges: [] }
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121')
    expect(screen.queryByText('ตรวจสอบสถานะปิดชั่วคราวไม่ได้ในขณะนี้')).not.toBeInTheDocument()
  })

  it('refetches closures every minute so changes made by staff show without a reload', () => {
    vi.useFakeTimers()
    mockViewport(true)
    renderMap()
    expect(graphState.reload).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(graphState.reload).toHaveBeenCalledTimes(1)

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(graphState.reload).toHaveBeenCalledTimes(2)
  })

  it('shows "ปิดชั่วคราว" with the window and reason in the room panel while the room is closed', () => {
    graphState.graph = {
      graphId: 'LC3',
      nodes: [
        roomNode('LC3-F1-R121', {
          closed: true,
          closedFrom: new Date(Date.now() - HOUR).toISOString(),
          closedUntil: new Date(Date.now() + HOUR).toISOString(),
          closedReason: 'ซ่อมเครื่องปรับอากาศ',
        }),
      ],
      edges: [],
    }
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121')

    const notice = screen.getByText('ปิดชั่วคราว', { selector: 'p' }).closest('[role="status"]')
    expect(notice).not.toBeNull()
    expect(notice).toHaveTextContent(/ช่วงเวลา: .+ – .+/)
    expect(notice).toHaveTextContent('เหตุผล: ซ่อมเครื่องปรับอากาศ')
  })

  it('shows no notice for an open room, or for a closure that has not started yet', () => {
    graphState.graph = {
      graphId: 'LC3',
      nodes: [
        roomNode('LC3-F1-R121', { closed: true, closedFrom: new Date(Date.now() + HOUR).toISOString() }),
      ],
      edges: [],
    }
    mockViewport(true)
    renderMap('/map?room=LC3-F1-R121')

    expect(screen.queryByText('ปิดชั่วคราว')).not.toBeInTheDocument()
  })

  it('highlights the hovered pin and switches floors after a 250ms dwell, cancelling on early leave (#228)', async () => {
    mockViewport(true)
    const user = userEvent.setup()
    renderMap('/map?q=CS102')

    // Switch manually to 2nd Floor so Floor 1 rooms in results are cross-floor
    await user.click(screen.getByRole('button', { name: '2nd Floor' }))
    expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')

    const resultBtn = screen
      .getAllByRole('button', { name: /ดูห้อง/ })
      .find((b) => within(b).queryByText('LC3-121'))!
    const resultList = resultBtn.closest('ul')!

    vi.useFakeTimers()
    try {
      // Hovering briefly (< 250ms) and leaving must NOT switch floors
      fireEvent.mouseEnter(resultBtn)
      act(() => {
        vi.advanceTimersByTime(150)
      })
      expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.mouseLeave(resultList)
      act(() => {
        vi.advanceTimersByTime(200)
      })
      expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')

      // A manual floor choice cancels the pending switch even if the selection is the same floor.
      fireEvent.mouseEnter(resultBtn)
      fireEvent.click(screen.getByRole('button', { name: '2nd Floor' }))
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')

      fireEvent.mouseEnter(resultBtn)
      fireEvent.click(screen.getByRole('button', { name: 'ซ่อนแผงด้านซ้าย' }))
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(screen.getByRole('button', { name: 'ขยายแผงด้านซ้าย' }))
      expect(screen.queryByTestId('room-hovered-pin')).not.toBeInTheDocument()

      // Dwelling >= 250ms switches to Floor 1 and illuminates the hovered pin
      fireEvent.mouseEnter(screen.getAllByRole('button', { name: /ดูห้อง/ })
        .find((button) => within(button).queryByText('LC3-121'))!)
      act(() => {
        vi.advanceTimersByTime(250)
      })
      expect(screen.getByRole('button', { name: '1st Floor' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByTestId('room-hovered-pin')).toHaveTextContent('121')
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores hover on a wide viewport whose primary pointer is coarse', () => {
    mockViewport(true, false)
    renderMap('/map?q=CS102')
    fireEvent.click(screen.getByRole('button', { name: '2nd Floor' }))
    const result = screen.getAllByRole('button', { name: /ดูห้อง/ })
      .find((button) => within(button).queryByText('LC3-121'))!
    vi.useFakeTimers()
    try {
      fireEvent.mouseEnter(result)
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getByRole('button', { name: '2nd Floor' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByTestId('room-hovered-pin')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
