import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// jsdom has no WebGL: replace only the GPU-facing classes, keep the rest of three.js real.
const gpu = vi.hoisted(() => ({
  composerThrows: false,
  rendererDispose: vi.fn(),
  passes: [] as unknown[],
  camera: null as import('three').Camera | null,
}))
vi.mock('three', async (importOriginal) => {
  const three = await importOriginal<typeof import('three')>()
  class FakeRenderer {
    domElement = document.createElement('canvas')
    shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false }
    outputColorSpace = ''
    toneMapping = 0
    toneMappingExposure = 1
    setPixelRatio() {}
    setSize() {}
    dispose = gpu.rendererDispose
  }
  return { ...three, WebGLRenderer: FakeRenderer }
})
vi.mock('three/addons/postprocessing/EffectComposer.js', () => ({
  EffectComposer: class {
    constructor() {
      if (gpu.composerThrows) throw new Error('render target allocation failed')
    }
    addPass(pass: unknown) {
      gpu.passes.push(pass)
    }
    setSize() {}
    render() {}
    dispose() {}
  },
}))
vi.mock('three/addons/postprocessing/RenderPass.js', () => ({
  RenderPass: class {
    constructor(_scene: unknown, camera: import('three').Camera) {
      gpu.camera = camera
    }
    dispose() {}
  },
}))
vi.mock('three/addons/postprocessing/OutputPass.js', () => ({
  OutputPass: class {
    dispose() {}
  },
}))
vi.mock('three/addons/postprocessing/SSAOPass.js', async () => {
  const { Matrix4 } = await import('three')
  return {
    SSAOPass: class {
      ssaoMaterial = {
        defines: {},
        uniforms: {
          cameraProjectionMatrix: { value: new Matrix4() },
          cameraInverseProjectionMatrix: { value: new Matrix4() },
        },
      }
      depthRenderMaterial = { defines: {} }
      dispose() {}
    },
  }
})
vi.mock('three/addons/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three')
  return {
    OrbitControls: class {
      target = new Vector3()
      mouseButtons = {}
      listenToKeyEvents() {}
      addEventListener() {}
      update() {}
      dispose() {}
    },
  }
})

// A model with just the two floor groups the scene requires.
vi.mock('three/addons/loaders/GLTFLoader.js', async () => {
  const { Group } = await import('three')
  return {
    GLTFLoader: class {
      setMeshoptDecoder() {
        return this
      }
      parseAsync() {
        const scene = new Group()
        for (const name of ['LC3_Floor_1', 'LC3_Floor_2']) {
          const floor = new Group()
          floor.name = name
          scene.add(floor)
        }
        return Promise.resolve({ scene })
      }
    },
  }
})

import * as THREE from 'three'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { CONTEXT_RESTORE_TIMEOUT, createMapScene, computeRouteRadius } from '../createMapScene'
import type { FoundRoute } from '../../../types/route'
import type { Room } from '../../../types/room'

beforeEach(() => {
  gpu.composerThrows = false
  gpu.passes = []
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  // Model never loads; these tests only cover the renderer lifecycle.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('createMapScene lifecycle', () => {
  it('releases the renderer and DOM it added when setup fails partway', () => {
    gpu.composerThrows = true
    const host = document.createElement('div')
    expect(() => createMapScene(host, vi.fn())).toThrow('render target allocation failed')
    expect(gpu.rendererDispose).toHaveBeenCalledOnce()
    expect(host.children).toHaveLength(0)
  })

  it('keeps 3D when a lost WebGL context is restored in time', () => {
    const host = document.createElement('div')
    const onUnavailable = vi.fn()
    const map = createMapScene(host, onUnavailable)
    const canvas = host.querySelector('canvas')!
    const lost = new Event('webglcontextlost', { cancelable: true })
    canvas.dispatchEvent(lost)
    expect(lost.defaultPrevented).toBe(true)
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    vi.advanceTimersByTime(CONTEXT_RESTORE_TIMEOUT)
    expect(onUnavailable).not.toHaveBeenCalled()
    map.dispose()
  })

  it('falls back when the context is not restored', () => {
    const host = document.createElement('div')
    const onUnavailable = vi.fn()
    const map = createMapScene(host, onUnavailable)
    host.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    vi.advanceTimersByTime(CONTEXT_RESTORE_TIMEOUT - 1)
    expect(onUnavailable).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onUnavailable).toHaveBeenCalledOnce()
    map.dispose()
  })

  it('does not fall back after disposal while the context is lost', () => {
    const host = document.createElement('div')
    const onUnavailable = vi.fn()
    const map = createMapScene(host, onUnavailable)
    host.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    map.dispose()
    vi.advanceTimersByTime(CONTEXT_RESTORE_TIMEOUT)
    expect(onUnavailable).not.toHaveBeenCalled()
  })

  it('skips ambient occlusion on touch screens, where it exhausts GPU memory', () => {
    const passesFor = (coarse: boolean) => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }))
      gpu.passes = []
      createMapScene(document.createElement('div'), vi.fn()).dispose()
      return gpu.passes.some((pass) => pass instanceof SSAOPass)
    }
    expect(passesFor(false)).toBe(true)
    expect(passesFor(true)).toBe(false)
  })
})

describe('createMapScene route (#145)', () => {
  const route: FoundRoute = {
    found: true,
    distance: 300,
    floors: [1, 2],
    path: [
      { nodeId: 'LC3_Junction_SM', floor: 1, x: 632, y: 484 },
      { nodeId: 'LC3_Junction_MStair', floor: 1, x: 620, y: 300 },
      { nodeId: 'LC3_stair-2', floor: 1, x: 622, y: 270 },
      { nodeId: 'LC3_F2_stair-2', floor: 2, x: 529, y: 228 },
      { nodeId: 'LC3_F2_201', floor: 2, x: 424, y: 280 },
    ],
    closuresAvoided: [],
  }

  it('draws the shown floor of the route, labels the stairs and frees the geometry when cleared', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready
    const disposeGeometry = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose')
    const onFloorChange = vi.fn()
    const state = { rooms: [], currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), onFloorChange, route }

    map.update(state)
    const label = host.querySelector<HTMLButtonElement>('.map3d-route-floor')
    expect(label?.textContent).toBe('ขึ้นบันไดไปชั้น 2')
    label!.click() // keyboard activation (detail 0)
    expect(onFloorChange).toHaveBeenCalledWith(2)
    expect(disposeGeometry).not.toHaveBeenCalled()

    // Same route and floor again: nothing is rebuilt.
    map.update({ ...state })
    expect(disposeGeometry).not.toHaveBeenCalled()

    map.update({ ...state, route: null })
    expect(disposeGeometry.mock.contexts.some((geometry) => geometry instanceof THREE.PlaneGeometry)).toBe(true)
    expect(host.querySelector('.map3d-route-floor')).toBeNull()

    disposeGeometry.mockRestore()
    map.dispose()
  })

  async function sceneWithRoute(currentFloor: number) {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const addToScene = vi.spyOn(THREE.Scene.prototype, 'add')
    const map = createMapScene(document.createElement('div'), vi.fn())
    await map.ready
    const routeGroup = addToScene.mock.calls.flat().find((object) => object.name === 'Route')!
    addToScene.mockRestore()
    map.update({ rooms: [], currentFloor, selectedRoomId: null, onSelectRoom: vi.fn(), route })
    return { map, routeGroup }
  }

  it('draws the line in from the start, then stops requesting animation frames', async () => {
    const { map, routeGroup } = await sceneWithRoute(2)
    const endMarker = routeGroup.children.at(-1)!
    expect(endMarker.visible).toBe(false)

    vi.advanceTimersByTime(1000)
    expect(routeGroup.children.every((child) => child.visible)).toBe(true)
    const frames = vi.spyOn(window, 'requestAnimationFrame')
    vi.advanceTimersByTime(500)
    expect(frames).not.toHaveBeenCalled()
    map.dispose()
  })

  it('shows the whole line at once when motion is reduced', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    const { map, routeGroup } = await sceneWithRoute(2)
    expect(routeGroup.children.every((child) => child.visible)).toBe(true)
    const tube = routeGroup.children.find((child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.PlaneGeometry)!
    expect(tube.scale.z).toBeGreaterThan(1)
    map.dispose()
  })

  it('resizes navigation line smoothly between bird eye view and close-up corridor view', () => {
    // Desktop bird's eye view (zoom <= 0.5): thick and bold (>= 0.40)
    expect(computeRouteRadius(0.35, false)).toBeGreaterThanOrEqual(0.40)
    expect(computeRouteRadius(0.5, false)).toBeGreaterThanOrEqual(0.40)

    // Desktop zoomed into hallway (zoom >= 2.3): slender ~0.14 (~30% of corridor)
    expect(computeRouteRadius(2.3, false)).toBeCloseTo(0.14, 2)
    expect(computeRouteRadius(4.0, false)).toBeCloseTo(0.14, 2)

    // Monotonically non-increasing: zooming in always narrows or preserves the width
    const r1 = computeRouteRadius(0.5, false)
    const r2 = computeRouteRadius(1.0, false)
    const r3 = computeRouteRadius(1.8, false)
    const r4 = computeRouteRadius(2.5, false)
    expect(r1).toBeGreaterThan(r2)
    expect(r2).toBeGreaterThan(r3)
    expect(r3).toBeGreaterThan(r4)

    // Mobile remains readable across all zoom levels
    expect(computeRouteRadius(0.5, true)).toBeGreaterThanOrEqual(0.50)
    expect(computeRouteRadius(3.0, true)).toBeGreaterThanOrEqual(0.26)
  })

  it('renders a return stairs button on later floors of the route', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready
    const onFloorChange = vi.fn()
    map.update({ rooms: [], currentFloor: 2, selectedRoomId: null, onSelectRoom: vi.fn(), onFloorChange, route })
    const button = host.querySelector<HTMLButtonElement>('.map3d-route-floor')
    expect(button).not.toBeNull()
    expect(button?.textContent).toBe('ลงบันไดไปชั้น 1')
    button?.click()
    expect(onFloorChange).toHaveBeenCalledWith(1)
    map.dispose()
  })

  it('declutters by hiding unrelated room markers during navigation', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready

    const testRooms: Room[] = [
      { id: '101', code: '101', nameThai: 'ห้อง 101', floor: 1, coordinates: { x: 10, y: 10 }, category: 'classroom' } as Room,
      { id: '102', code: '102', nameThai: 'ห้อง 102', floor: 1, coordinates: { x: 20, y: 20 }, category: 'classroom' } as Room,
      { id: '103', code: '103', nameThai: 'ห้อง 103', floor: 1, coordinates: { x: 30, y: 30 }, category: 'classroom' } as Room,
      { id: '104', code: '104', nameThai: 'ห้อง 104', floor: 1, coordinates: { x: 625, y: 290 }, category: 'classroom' } as Room,
    ]

    // Without route: all 4 rooms visible on floor 1
    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route: null })
    expect(host.querySelectorAll('.map3d-marker')).toHaveLength(4)

    // With route to 101: destination (101) and corridor room (104) are rendered; unrelated rooms (102, 103) hidden
    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: '101', onSelectRoom: vi.fn(), route })
    const roomMarkers = host.querySelectorAll<HTMLElement>('.map3d-marker[data-room-id]:not([data-origin="true"])')
    expect(roomMarkers).toHaveLength(2)
    const roomIds = Array.from(roomMarkers).map((m) => m.dataset.roomId)
    expect(roomIds).toContain('101')
    expect(roomIds).toContain('104')

    // Origin entrance marker is also present with data-origin
    const originMarker = host.querySelector<HTMLElement>('.map3d-marker[data-origin="true"]')
    expect(originMarker).not.toBeNull()
    expect(originMarker?.textContent).toContain('ทางเข้าอาคาร 1')

    // When route is cleared: all 4 rooms re-appear
    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route: null })
    expect(host.querySelectorAll('.map3d-marker')).toHaveLength(4)

    map.dispose()
  })

  it('renders grounded destination drop pin with integrated glyph and stem during navigation', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready

    const testRooms: Room[] = [
      { id: '201', code: '201', nameThai: 'ห้อง 201', floor: 2, coordinates: { x: 424, y: 280 }, category: 'classroom' } as Room,
    ]

    // Without route: selected room has aria-pressed='true' but no destination glyph or stem
    map.update({ rooms: testRooms, currentFloor: 2, selectedRoomId: '201', onSelectRoom: vi.fn(), route: null })
    const markerWithoutRoute = host.querySelector<HTMLButtonElement>('[data-room-id="201"]')
    expect(markerWithoutRoute).not.toBeNull()
    expect(markerWithoutRoute?.getAttribute('aria-pressed')).toBe('true')
    expect(markerWithoutRoute?.dataset.destination).toBeUndefined()
    expect(markerWithoutRoute?.querySelector('.map3d-glyph-dest')).toBeNull()
    expect(markerWithoutRoute?.querySelector('.map3d-pin-stem')).toBeNull()

    // With route to 201: destination drop pin has integrated glyph and downward ground stem
    map.update({ rooms: testRooms, currentFloor: 2, selectedRoomId: '201', onSelectRoom: vi.fn(), route })
    const markerWithRoute = host.querySelector<HTMLButtonElement>('[data-room-id="201"]')
    expect(markerWithRoute).not.toBeNull()
    expect(markerWithRoute?.dataset.destination).toBe('true')
    const glyph = markerWithRoute?.querySelector('.map3d-glyph-dest')
    expect(glyph).not.toBeNull()
    expect(glyph?.querySelector('.map3d-glyph-dest-inner')).not.toBeNull()
    const stem = markerWithRoute?.querySelector('.map3d-pin-stem')
    expect(stem).not.toBeNull()

    map.dispose()
  })

  it('renders grounded origin drop pin with integrated circle glyph and downward stem during navigation', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready

    const testRooms: Room[] = [
      { id: '101', code: '101', nameThai: 'ห้อง 101', floor: 1, coordinates: { x: 424, y: 280 }, category: 'classroom' } as Room,
    ]

    // Navigation starting from entrance: origin button created with circle glyph and downward stem
    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: '101', onSelectRoom: vi.fn(), route })
    const originEntranceMarker = host.querySelector<HTMLButtonElement>('.map3d-marker[data-origin="true"]')
    expect(originEntranceMarker).not.toBeNull()
    expect(originEntranceMarker?.textContent).toContain('ทางเข้าอาคาร 1')
    const entranceGlyph = originEntranceMarker?.querySelector('.map3d-glyph-origin')
    expect(entranceGlyph).not.toBeNull()
    expect(entranceGlyph?.querySelector('.map3d-glyph-origin-inner')).not.toBeNull()
    const entranceStem = originEntranceMarker?.querySelector('.map3d-pin-stem')
    expect(entranceStem).not.toBeNull()

    // Navigation starting from a room: origin room node has data-origin='true', circle glyph and downward stem
    const roomOriginRoute: FoundRoute = {
      ...route,
      path: [
        { nodeId: 'LC3-F1-101', locationId: '101', floor: 1, x: 424, y: 280 },
        { nodeId: 'LC3_F2_201', locationId: '201', floor: 2, x: 500, y: 300 },
      ],
    }
    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route: roomOriginRoute })
    const originRoomMarker = host.querySelector<HTMLButtonElement>('[data-room-id="101"]')
    expect(originRoomMarker).not.toBeNull()
    expect(originRoomMarker?.dataset.origin).toBe('true')
    const roomGlyph = originRoomMarker?.querySelector('.map3d-glyph-origin')
    expect(roomGlyph).not.toBeNull()
    expect(roomGlyph?.querySelector('.map3d-glyph-origin-inner')).not.toBeNull()
    const roomStem = originRoomMarker?.querySelector('.map3d-pin-stem')
    expect(roomStem).not.toBeNull()

    map.dispose()
  })

  it('reuses the route origin marker when its entrance is hovered', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready
    map.update({ rooms: [], currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route })
    const origin = host.querySelector<HTMLElement>('[data-origin="true"]')
    expect(origin).not.toBeNull()
    map.setHoveredLocation?.('LC3_Junction_SM')
    expect(origin).toHaveAttribute('data-hovered', 'true')
    expect(host.querySelector('[data-ephemeral-hover="true"]')).toBeNull()
    map.dispose()
  })

  it('waits for hover to settle, cancels a sweep, and pans after a change of floor', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    Object.defineProperties(host, { clientWidth: { value: 900 }, clientHeight: { value: 700 } })
    const map = createMapScene(host, vi.fn())
    await map.ready
    const testRooms: Room[] = [
      { id: '101', floor: 1, coordinates: { x: 2500, y: 1500 }, category: 'lecture_room' } as Room,
      { id: '201', floor: 2, coordinates: { x: 2600, y: 1600 }, category: 'lecture_room' } as Room,
    ]
    const state = { rooms: testRooms, currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route: null }
    map.update(state)
    const camera = gpu.camera!
    const initial = camera.position.clone()
    map.setHoveredLocation?.('101')
    vi.advanceTimersByTime(100)
    expect(camera.position.equals(initial)).toBe(true)
    map.setHoveredLocation?.(null)
    vi.advanceTimersByTime(200)
    expect(camera.position.equals(initial)).toBe(true)

    map.setHoveredLocation?.('201')
    map.update({ ...state, currentFloor: 2 })
    const floorTwoStart = camera.position.clone()
    vi.advanceTimersByTime(149)
    expect(camera.position.equals(floorTwoStart)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(camera.position.equals(floorTwoStart)).toBe(false)
    map.dispose()
  })

  it('highlights a hovered marker in place via setHoveredLocation without rebuilding markers and clears cleanly', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, headers: new Headers(), body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
    )
    const host = document.createElement('div')
    const map = createMapScene(host, vi.fn())
    await map.ready

    const testRooms: Room[] = [
      { id: '101', code: '101', nameThai: 'ห้อง 101', floor: 1, coordinates: { x: 424, y: 280 }, category: 'lecture_room' } as Room,
      { id: '102', code: '102', nameThai: 'ห้อง 102', floor: 1, coordinates: { x: 460, y: 280 }, category: 'lecture_room' } as Room,
      { id: '201', code: '201', nameThai: 'ห้อง 201', floor: 2, coordinates: { x: 424, y: 280 }, category: 'lecture_room' } as Room,
    ]

    map.update({ rooms: testRooms, currentFloor: 1, selectedRoomId: null, onSelectRoom: vi.fn(), route: null })
    const labels = host.querySelector<HTMLElement>('.map3d-labels')!
    const markerBefore = host.querySelector<HTMLButtonElement>('[data-room-id="101"]')!

    map.setHoveredLocation?.('101')
    const markerAfter = host.querySelector<HTMLButtonElement>('[data-room-id="101"]')!
    expect(markerAfter).toBe(markerBefore)
    expect(markerAfter.dataset.hovered).toBe('true')
    expect(labels.dataset.hasHover).toBe('true')
    expect(markerAfter.querySelector('.map3d-hover-stem')).not.toBeNull()
    expect(markerAfter.querySelector('.map3d-hover-ring')).not.toBeNull()

    // Ephemeral entrance hover during navigation or normal explore creates a temporary marker that cleans up on null
    map.setHoveredLocation?.('LC3_Junction_SM')
    expect(markerAfter.dataset.hovered).toBeUndefined()
    const ephemeralEntrance = host.querySelector<HTMLButtonElement>('[data-ephemeral-hover="true"][data-room-id="LC3_Junction_SM"]')
    expect(ephemeralEntrance).not.toBeNull()
    expect(ephemeralEntrance?.textContent).toContain('ทางเข้าอาคาร 1')

    map.setHoveredLocation?.(null)
    expect(labels.dataset.hasHover).toBeUndefined()
    expect(host.querySelector('.map3d-hover-stem')).toBeNull()
    expect(host.querySelector('.map3d-hover-ring')).toBeNull()
    expect(host.querySelector('[data-ephemeral-hover="true"]')).toBeNull()

    // Hover persists when switching to the target room's floor
    map.setHoveredLocation?.('201')
    expect(labels.dataset.hasHover).toBeUndefined()
    map.update({ rooms: testRooms, currentFloor: 2, selectedRoomId: null, onSelectRoom: vi.fn(), route: null })
    const floor2Marker = host.querySelector<HTMLButtonElement>('[data-room-id="201"]')
    expect(floor2Marker?.dataset.hovered).toBe('true')
    expect(labels.dataset.hasHover).toBe('true')

    map.dispose()
  })
})
