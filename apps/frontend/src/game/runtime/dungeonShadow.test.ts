import { afterEach, describe, expect, it, vi } from 'vitest'

import { dungeonRayDistance } from './dungeonLightRay'
import { dungeonLightPath, dungeonOcclusion } from './dungeonShadow'
import { readDungeonArt } from './mapDungeonArt'
import { mapHasLineOfSight, type MapVisibility } from './mapVisibility'

const origin = { x: 24, y: 24 }
const diagonal = { x: Math.SQRT1_2, y: Math.SQRT1_2 }

function mapWithWall(column: number, row: number): MapVisibility {
    return {
        width: 5,
        height: 4,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array.from({ length: 20 }, (_, index) => index === row * 5 + column),
    }
}

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe('dungeon light rays', () => {
    it('stops at the wall face and preserves the requested radius inside clear space', () => {
        const map = mapWithWall(3, 1)
        expect(dungeonRayDistance(map, origin, { x: 1, y: 0 }, 64)).toBe(24)
        expect(dungeonRayDistance(map, origin, { x: 1, y: 0 }, 20)).toBe(20)
        expect(dungeonRayDistance(map, origin, { x: 0, y: -1 }, 64)).toBe(24)
    })

    it('does not cast through a blocked corner or start inside an opaque tile', () => {
        const map = mapWithWall(2, 1)
        expect(dungeonRayDistance(map, origin, diagonal, 64)).toBeCloseTo(Math.hypot(8, 8))
        expect(dungeonRayDistance(map, { x: 40, y: 24 }, diagonal, 64)).toBe(0)
    })

    it('casts narrow shadows from column feet while physical sight still uses the tile', () => {
        const map = mapWithWall(2, 1)
        map.dungeonColumnFootprints = new Map([[7, { x: 34, y: 20, width: 12, height: 4 }]])
        const north = { x: 0, y: -1 }
        const west = { x: -1, y: 0 }

        expect(dungeonRayDistance(map, { x: 40, y: 40 }, north, 32)).toBe(16)
        expect(dungeonRayDistance(map, { x: 56, y: 22 }, west, 32)).toBe(10)
        expect(dungeonRayDistance(map, { x: 33, y: 40 }, north, 32)).toBe(32)
        expect(dungeonRayDistance(map, { x: 56, y: 25 }, west, 32)).toBe(32)
        expect(dungeonRayDistance(map, { x: 40, y: 28 }, north, 32)).toBe(4)
        expect(dungeonRayDistance(map, { x: 40, y: 22 }, north, 32)).toBe(0)
        expect(mapHasLineOfSight(map, { x: 33, y: 40 }, { x: 33, y: 8 })).toBe(false)
    })
})

it('lights a flush staircase without exposing the wall above it', () => {
    vi.stubGlobal('Path2D', RecordedPath)
    const map = mapWithWall(2, 1)
    const walls = Array<number>(20).fill(0)
    // The solid tile also borders a room to the north.
    walls[7] = 3162
    walls[12] = 3162
    map.resourceBase = map.solid.slice()
    map.dungeonMasonry = { firstgid: 3161, walls, passageTiles: new Map([[12, 'facade']]) }

    const from = (y: number) => dungeonOcclusion(map, { x: 40, y }, 64)
    expect([...from(56).walls.values()].map(({ y }) => y)).toEqual([32])
    expect([...from(8).walls.values()].map(({ y }) => y)).toEqual([16])
})

it('projects opaque upper pixels on visible columns and closed arches without opening sight', () => {
    vi.stubGlobal('Path2D', RecordedPath)
    const drawImage = vi.fn<CanvasRenderingContext2D['drawImage']>()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage,
        getImageData: (_x: number, _y: number, width: number, height: number) => {
            const data = new Uint8ClampedArray(width * height * 4)
            const opaque = (13 * width + width / 2) * 4 + 3
            data[opaque] = 255
            data[opaque - 4] = 128
            return { data }
        },
    } as unknown as CanvasRenderingContext2D)

    const map: MapVisibility = {
        width: 9,
        height: 9,
        tileWidth: 16,
        tileHeight: 16,
        solid: Array.from({ length: 81 }, (_, index) => [38, 39, 42].includes(index)),
        resourceBase: Array.from({ length: 81 }, (_, index) => index === 42),
        dungeonMasonry: { firstgid: 3161, walls: [], passageTiles: new Map() },
    }
    const bitmap = document.createElement('canvas')
    bitmap.width = 16
    bitmap.height = 48
    const atlas = document.createElement('img')
    const art = readDungeonArt(
        map,
        [
            {
                id: 'column',
                kind: 'dungeon-column',
                x: 96,
                y: 36,
                baseY: 72,
                width: 16,
                height: 48,
                bitmap,
            },
        ],
        new Map([['door', { name: 'Door', x: 32, y: 64 }]]),
        atlas
    )
    expect(drawImage).toHaveBeenNthCalledWith(1, atlas, 80, 224, 32, 48, 0, 0, 32, 48)
    expect(drawImage).toHaveBeenNthCalledWith(2, atlas, 32, 224, 32, 48, 0, 0, 32, 48)
    expect(art?.ids.has('door')).toBe(true)
    expect(map.dungeonColumnFootprints?.get(42)).toEqual({ x: 98, y: 68, width: 12, height: 4 })

    const observer = { x: 72, y: 92 }
    const view = dungeonOcclusion(map, observer, 96)
    expect([...view.walls.values()].some(({ x, y }) => x === 96 && y === 64)).toBe(false)
    expect(projectedPixels(dungeonLightPath(view))).toEqual([
        [104, 49, 1, 1],
        [48, 45, 1, 1],
    ])
    expect(mapHasLineOfSight(map, observer, { x: 48, y: 45 })).toBe(false)
    expect(mapHasLineOfSight(map, { x: 104, y: 92 }, { x: 104, y: 49 })).toBe(false)

    map.solid[38] = false
    map.solid[39] = false
    const openView = dungeonOcclusion(map, observer, 96)
    expect(projectedPixels(dungeonLightPath(openView))).toEqual([[104, 49, 1, 1]])
    expect(mapHasLineOfSight(map, observer, { x: 48, y: 45 })).toBe(true)
})

class RecordedPath {
    public readonly rects: number[][] = []
    public readonly addPath = vi.fn<(path: RecordedPath) => void>()
    public readonly moveTo = vi.fn<(x: number, y: number) => void>()
    public readonly lineTo = vi.fn<(x: number, y: number) => void>()
    public readonly closePath = vi.fn<() => void>()

    public rect(x: number, y: number, width: number, height: number): void {
        this.rects.push([x, y, width, height])
    }
}

function projectedPixels(path: Path2D): number[][] {
    return (path as unknown as RecordedPath).addPath.mock.calls.flatMap(([shape]) => shape.rects)
}
