import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScheduleSlot } from '../../types/schedule'

const { getSchedules } = vi.hoisted(() => ({
  getSchedules: vi.fn<(options?: { roomCode?: string; bypassCache?: boolean }) => Promise<ScheduleSlot[]>>(),
}))

vi.mock('../../services/schedulesService.ts', () => ({
  getSchedules,
  SCHEDULES_CACHE_TTL_MS: 60_000,
}))

import { useRoomSchedules } from '../useRoomSchedules'
import { SCHEDULES_CACHE_TTL_MS } from '../../services/schedulesService'

const roomSchedule: ScheduleSlot = {
  roomCode: 'LC3-103',
  eventCode: 'CS101',
  eventName: 'CS 101',
  dayOfWeek: 'MON',
  startTime: '09:00',
  endTime: '10:30',
  eventType: 'class',
}

describe('useRoomSchedules', () => {
  afterEach(() => {
    getSchedules.mockReset()
    vi.useRealTimers()
  })

  it('loads only the requested room schedule', async () => {
    getSchedules.mockResolvedValue([roomSchedule])

    const { result } = renderHook(() => useRoomSchedules('LC3-103'))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(getSchedules).toHaveBeenCalledWith({ roomCode: 'LC3-103', bypassCache: true })
    expect(result.current.schedules).toEqual([roomSchedule])
    expect(result.current.error).toBeNull()
  })

  it('refreshes room schedules at the 60-second cache TTL', async () => {
    vi.useFakeTimers()
    getSchedules.mockResolvedValueOnce([roomSchedule]).mockResolvedValueOnce([
      { ...roomSchedule, eventCode: 'UPDATED101' },
    ])
    const { result, unmount } = renderHook(() => useRoomSchedules('LC3-103'))

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.schedules[0]?.eventCode).toBe('CS101')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SCHEDULES_CACHE_TTL_MS)
    })

    expect(result.current.schedules[0]?.eventCode).toBe('UPDATED101')
    expect(getSchedules).toHaveBeenLastCalledWith({
      roomCode: 'LC3-103',
      bypassCache: true,
    })
    unmount()
    vi.useRealTimers()
  })

  it('does not refresh on focus again until the last fetch reaches the TTL', async () => {
    vi.useFakeTimers()
    getSchedules
      .mockResolvedValueOnce([roomSchedule])
      .mockResolvedValueOnce([{ ...roomSchedule, eventCode: 'UPDATED101' }])
    const { result, unmount } = renderHook(() => useRoomSchedules('LC3-103'))

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    act(() => {
      window.dispatchEvent(new Event('focus'))
      vi.setSystemTime(Date.now() + SCHEDULES_CACHE_TTL_MS - 1)
      window.dispatchEvent(new Event('focus'))
    })
    expect(getSchedules).toHaveBeenCalledTimes(1)

    act(() => {
      vi.setSystemTime(Date.now() + 1)
      window.dispatchEvent(new Event('focus'))
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(getSchedules).toHaveBeenCalledTimes(2)
    expect(result.current.schedules[0]?.eventCode).toBe('UPDATED101')
    unmount()
  })

  it('does not fetch when no room is selected', () => {
    const { result } = renderHook(() => useRoomSchedules(null))

    expect(getSchedules).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.schedules).toEqual([])
  })

  it('reports fetch failures and supports retrying', async () => {
    let resolveRetry: ((schedules: ScheduleSlot[]) => void) | undefined
    getSchedules
      .mockRejectedValueOnce(new Error('API unavailable'))
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveRetry = resolve
      }))

    const { result } = renderHook(() => useRoomSchedules('LC3-103'))
    await waitFor(() => expect(result.current.error?.message).toBe('API unavailable'))

    act(() => result.current.reload())

    expect(result.current.loading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.schedules).toEqual([])

    await act(async () => {
      resolveRetry?.([roomSchedule])
    })

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.schedules).toEqual([roomSchedule])
    expect(result.current.error).toBeNull()
    expect(getSchedules).toHaveBeenCalledTimes(2)
    expect(getSchedules).toHaveBeenLastCalledWith({ roomCode: 'LC3-103', bypassCache: true })
  })

  it('keeps the loaded room schedule when a focus refresh fails', async () => {
    vi.useFakeTimers()
    getSchedules.mockResolvedValueOnce([roomSchedule]).mockRejectedValueOnce(new Error('Network unavailable'))

    const { result } = renderHook(() => useRoomSchedules('LC3-103'))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.loading).toBe(false)

    act(() => {
      vi.setSystemTime(Date.now() + SCHEDULES_CACHE_TTL_MS)
      window.dispatchEvent(new Event('focus'))
    })

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(getSchedules).toHaveBeenCalledTimes(2)
    expect(result.current.schedules).toEqual([roomSchedule])
    expect(result.current.error).toBeNull()
  })

  it('prevents a focus event or older request from replacing a fresh reload()', async () => {
    vi.useFakeTimers()
    let resolveFocus!: (schedules: ScheduleSlot[]) => void
    let resolveReload!: (schedules: ScheduleSlot[]) => void
    const freshSchedule: ScheduleSlot = { ...roomSchedule, eventCode: 'FRESH101' }
    const staleSchedule: ScheduleSlot = { ...roomSchedule, eventCode: 'STALE101' }

    getSchedules
      .mockResolvedValueOnce([roomSchedule])
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFocus = resolve }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveReload = resolve }))

    const { result } = renderHook(() => useRoomSchedules('LC3-103'))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    act(() => {
      vi.setSystemTime(Date.now() + SCHEDULES_CACHE_TTL_MS)
      window.dispatchEvent(new Event('focus'))
    })
    act(() => {
      result.current.reload()
    })
    // A focus event firing while reload() is in-flight is ignored so it cannot overwrite the fresh reload
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(getSchedules).toHaveBeenCalledTimes(3)

    await act(async () => {
      resolveReload([freshSchedule])
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.schedules).toEqual([freshSchedule])

    await act(async () => {
      resolveFocus([staleSchedule])
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.schedules).toEqual([freshSchedule])
  })

  it('shows the known room schedule while a newly opened room loads, then the fresh one', async () => {
    let resolveRoom!: (schedules: ScheduleSlot[]) => void
    const known = [{ ...roomSchedule, roomCode: 'LC3-104', eventCode: 'KNOWN104' }]
    const fresh = [{ ...roomSchedule, roomCode: 'LC3-104', eventCode: 'FRESH104' }]
    getSchedules
      .mockResolvedValueOnce([roomSchedule])
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRoom = resolve }))

    const { result, rerender } = renderHook(
      ({ code, knownSchedules }: { code: string; knownSchedules: ScheduleSlot[] }) =>
        useRoomSchedules(code, knownSchedules),
      { initialProps: { code: 'LC3-103', knownSchedules: [roomSchedule] } },
    )
    await waitFor(() => expect(getSchedules).toHaveBeenCalledTimes(1))
    await act(async () => {})

    rerender({ code: 'LC3-104', knownSchedules: known })
    expect(result.current.loading).toBe(false)
    expect(result.current.schedules).toEqual(known)
    // Still asks the API for the latest room: staff may just have moved an event (#148).
    expect(getSchedules).toHaveBeenLastCalledWith({ roomCode: 'LC3-104', bypassCache: true })

    await act(async () => resolveRoom(fresh))
    expect(result.current.schedules).toEqual(fresh)
  })

  it('treats a known empty room schedule as loaded, and prefers the fresh empty one', async () => {
    let resolveRoom!: (schedules: ScheduleSlot[]) => void
    getSchedules.mockImplementationOnce(() => new Promise((resolve) => { resolveRoom = resolve }))
    const { result, rerender } = renderHook(
      ({ known }: { known: ScheduleSlot[] }) => useRoomSchedules('LC3-103', known),
      { initialProps: { known: [] as ScheduleSlot[] } },
    )
    expect(result.current.loading).toBe(false)
    expect(result.current.schedules).toEqual([])

    await act(async () => resolveRoom([]))
    rerender({ known: [roomSchedule] })
    expect(result.current.schedules).toEqual([])
  })

  it('keeps a confirmed empty room schedule when a later refresh fails', async () => {
    vi.useFakeTimers()
    getSchedules.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Network unavailable'))

    const { result } = renderHook(() => useRoomSchedules('LC3-103', [roomSchedule]))
    await act(async () => {})
    expect(result.current.schedules).toEqual([])

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SCHEDULES_CACHE_TTL_MS)
    })

    expect(getSchedules).toHaveBeenCalledTimes(2)
    expect(result.current.schedules).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('keeps the latest room schedule visible during an explicit reload', async () => {
    const latest = [{ ...roomSchedule, eventCode: 'LATEST101' }]
    let resolveReload!: (schedules: ScheduleSlot[]) => void
    getSchedules.mockResolvedValueOnce(latest).mockImplementationOnce(
      () => new Promise((resolve) => { resolveReload = resolve }),
    )

    const { result } = renderHook(() => useRoomSchedules('LC3-103', [roomSchedule]))
    await waitFor(() => expect(result.current.schedules).toEqual(latest))

    act(() => result.current.reload())
    expect(result.current.schedules).toEqual(latest)
    expect(result.current.loading).toBe(false)

    await act(async () => resolveReload([]))
    expect(result.current.schedules).toEqual([])
  })

  it('keeps the known room schedule when the room request fails', async () => {
    getSchedules.mockRejectedValueOnce(new Error('API unavailable'))
    const known = [roomSchedule]
    const { result } = renderHook(() => useRoomSchedules('LC3-103', known))
    await act(async () => {})

    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.schedules).toEqual(known)
  })

  it('reports a failed request after switching rooms instead of loading forever', async () => {
    getSchedules
      .mockResolvedValueOnce([roomSchedule])
      .mockRejectedValueOnce(new Error('API unavailable'))
    const { result, rerender } = renderHook(({ code }) => useRoomSchedules(code), {
      initialProps: { code: 'LC3-103' },
    })
    await waitFor(() => expect(result.current.loading).toBe(false))

    rerender({ code: 'LC3-104' })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error?.message).toBe('API unavailable')
    expect(result.current.schedules).toEqual([])
  })
})
