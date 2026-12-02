import { useCallback, useEffect, useRef, useState } from 'react'
import { getSchedules, SCHEDULES_CACHE_TTL_MS } from '../services/schedulesService.ts'
import type { ScheduleSlot } from '../types/schedule.ts'

export interface UseRoomSchedulesResult {
  schedules: ScheduleSlot[]
  loading: boolean
  error: Error | null
  reload: (background?: boolean) => void
}

/**
 * A room's schedules, always asked fresh from the API so a moved event shows up (#148).
 *
 * `knownSchedules` is what the caller already has for this room (undefined when it has nothing
 * yet). It is the fallback until the room's first successful response. That response,
 * including an empty schedule, stays visible during a reload or if a refresh fails.
 */
export function useRoomSchedules(
  roomCode: string | null | undefined,
  knownSchedules?: ScheduleSlot[],
): UseRoomSchedulesResult {
  const [result, setResult] = useState<{
    roomCode: string
    schedules: ScheduleSlot[] | undefined
    loading: boolean
    error: Error | null
  }>(() => ({
    roomCode: roomCode ?? '',
    schedules: undefined,
    loading: Boolean(roomCode),
    error: null,
  }))
  const [attempt, setAttempt] = useState(0)
  const latestRequestIdRef = useRef(0)
  const lastFetchedAtRef = useRef(0)

  useEffect(() => {
    let isMounted = true
    let bypassInFlight = false

    if (!roomCode) return

    const fetchRoomSchedules = (bypassCache = false) => {
      if (bypassInFlight) return
      const requestId = ++latestRequestIdRef.current
      lastFetchedAtRef.current = Date.now()
      if (bypassCache) {
        bypassInFlight = true
      }
      getSchedules({ roomCode, ...(bypassCache ? { bypassCache: true } : {}) })
        .then((data) => {
          if (!isMounted || requestId !== latestRequestIdRef.current) return
          setResult({ roomCode, schedules: data, loading: false, error: null })
        })
        .catch((err) => {
          if (!isMounted || requestId !== latestRequestIdRef.current) return
          const fetchError = err instanceof Error ? err : new Error(String(err))
          setResult((current) => {
            if (current.roomCode === roomCode && current.schedules !== undefined) {
              return { ...current, loading: false }
            }
            return { roomCode, schedules: undefined, loading: false, error: fetchError }
          })
        })
        .finally(() => {
          if (bypassCache) {
            bypassInFlight = false
          }
        })
    }

    fetchRoomSchedules(true)

    const refreshIfStale = () => {
      if (Date.now() - lastFetchedAtRef.current >= SCHEDULES_CACHE_TTL_MS) {
        fetchRoomSchedules(true)
      }
    }
    const onFocus = () => refreshIfStale()
    const refreshTimer = window.setInterval(refreshIfStale, SCHEDULES_CACHE_TTL_MS)
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocus)
    }

    return () => {
      isMounted = false
      window.clearInterval(refreshTimer)
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocus)
      }
    }
  }, [roomCode, attempt])

  const reload = useCallback((background = false) => {
    if (roomCode) {
      setResult((current) =>
        current.roomCode === roomCode
          ? { ...current, loading: !background, error: null }
          : current,
      )
    }
    setAttempt((value) => value + 1)
  }, [roomCode])

  const isCurrentRoom = Boolean(roomCode) && result.roomCode === roomCode
  const visibleSchedules = roomCode
    ? (isCurrentRoom ? result.schedules : undefined) ?? knownSchedules
    : undefined
  if (visibleSchedules !== undefined) {
    return { schedules: visibleSchedules, loading: false, error: null, reload }
  }
  return {
    schedules: [],
    loading: Boolean(roomCode) && (!isCurrentRoom || result.loading),
    error: isCurrentRoom ? result.error : null,
    reload,
  }
}
