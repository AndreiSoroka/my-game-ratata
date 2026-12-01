import type { Vector2, WorldDirection, WorldObjectBounds } from '@my-game-ratata/contracts'

import type { TiledLandmark } from './mapLandmarks'
import type { MapVisibility } from './mapVisibility'
import type { TiledTilesetRef } from './tiledMapAssets'

export interface DungeonWallTrim {
    floorOffset: Vector2
    left: number
    top: number
    width: number
    height: number
}

export type DungeonWallFaces = Readonly<
    Partial<Record<WorldDirection, WorldObjectBounds>> & { reversibleSouthFace?: boolean }
>

export function setDungeonWallArt(
    visibility: MapVisibility,
    walls: readonly number[],
    tilesets: readonly TiledTilesetRef[],
    furnishings: readonly number[] = [],
    passages: readonly TiledLandmark[] = [],
    coping: readonly number[] = []
): void {
    const faces = readDungeonWallFaces(tilesets)
    visibility.dungeonWallTrim = {
        walls,
        tiles: readDungeonWallTrim(tilesets),
        faces,
        passageTrim: readPassageTrim(visibility.width, furnishings, tilesets, coping),
        stairBacks: readStairWallFaces(visibility, walls, faces, passages),
    }
}

function readPassageTrim(
    width: number,
    furnishings: readonly number[],
    tilesets: readonly TiledTilesetRef[],
    coping: readonly number[]
): ReadonlyMap<number, DungeonWallTrim> {
    const surfaceExitGid = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-surface-exit.json'
    )?.firstgid
    const compactAscentGid = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-compact-ascent.json'
    )?.firstgid
    const trim = new Map<number, DungeonWallTrim>()
    coping.forEach((gid, index) => {
        if (gid !== 0) trim.set(index, northCap)
    })
    if (surfaceExitGid === undefined && compactAscentGid === undefined) return trim

    furnishings.forEach((gid, index) => {
        if (gid === compactAscentGid) {
            trim.set(index, compactAscentTrim)
            return
        }
        if (gid !== surfaceExitGid || index % width === width - 1) return
        const front = index + width
        if (
            furnishings[index + 1] === surfaceExitGid + 1 &&
            furnishings[front] === surfaceExitGid + 2 &&
            furnishings[front + 1] === surfaceExitGid + 3
        ) {
            trim.set(front, surfaceExitTrim)
            trim.set(front + 1, surfaceExitTrim)
        }
    })
    return trim
}

// The front tiles sit on the wall plane, including their cap four pixels above the facade.
const surfaceExitTrim: DungeonWallTrim = {
    floorOffset: { x: 0, y: 1 },
    left: 0,
    top: -4,
    width: 16,
    height: 20,
}

const compactAscentTrim: DungeonWallTrim = { ...surfaceExitTrim, top: 0, height: 16 }

const stairBackOffsets = {
    north: { x: 0, y: 2, outside: 'south' },
    east: { x: -1, y: 0, outside: 'west' },
    south: { x: 0, y: -1, outside: 'north' },
    west: { x: 2, y: 0, outside: 'east' },
} as const

function readStairWallFaces(
    map: MapVisibility,
    walls: readonly number[],
    tileFaces: ReadonlyMap<number, DungeonWallFaces>,
    passages: readonly TiledLandmark[]
): ReadonlyMap<number, DungeonWallFaces> {
    const backs = new Map<number, DungeonWallFaces>()
    const addFace = (cell: number, from: WorldDirection, to: WorldDirection) => {
        const faces = tileFaces.get(walls[cell] ?? 0)
        const art = faces?.[from]
        if (art) backs.set(cell, { ...faces, [to]: art })
    }
    for (const passage of passages) {
        const opening = wideStairOpening(map, passage)
        if (!opening) continue
        const { x, y, side } = opening
        const offset = stairBackOffsets[side]
        const first = (y + offset.y) * map.width + x + offset.x
        addFace(first, side, offset.outside)
        addFace(first + (offset.x === 0 ? 1 : map.width), side, offset.outside)
        if (offset.x === 0) continue
        // A lower flank may be shared by the stair recess and a second corridor.
        // Both approaches can light the masonry without passing through it.
        const lower = (y + 2) * map.width + x
        addFace(lower, 'south', 'north')
        addFace(lower + 1, 'south', 'north')
    }
    return backs
}

function wideStairOpening(
    map: MapVisibility,
    passage: TiledLandmark
): { x: number; y: number; side: WorldDirection } | undefined {
    const property = (key: string) => passage.properties?.find(({ name }) => name === key)?.value
    const side = property('entrySide')
    const triggerX = property('triggerX')
    const triggerY = property('triggerY')
    if (
        (side !== 'north' && side !== 'east' && side !== 'south' && side !== 'west') ||
        property('triggerWidth') !== 2 * map.tileWidth ||
        property('triggerHeight') !== 2 * map.tileHeight ||
        typeof triggerX !== 'number' ||
        typeof triggerY !== 'number'
    )
        return

    const x = triggerX / map.tileWidth
    const y = triggerY / map.tileHeight
    // Both side rails and the rear row fit within the map around a wide staircase.
    if (
        [x, y].every(Number.isInteger) &&
        Math.min(x, y) > 0 &&
        Math.min(map.width - x, map.height - y) > 2
    )
        return { x, y, side }
}

const wallFace = { x: 0, y: 0, width: 16, height: 16 }
const westRail = { ...wallFace, width: 5 }
const eastRail = { ...westRail, x: 11 }
const northFace = { ...wallFace, height: 8 }

export function readDungeonWallFaces(tilesets: readonly TiledTilesetRef[]) {
    const faces = new Map<number, DungeonWallFaces>()
    const stone = tilesets.find(({ source }) => source === 'tilesets/0x72Dungeon/dungeon.json')
    if (stone) {
        faces.set(stone.firstgid + 2, {})
        for (const tile of [33, 35]) faces.set(stone.firstgid + tile, { south: wallFace })
        faces.set(stone.firstgid + 34, { south: wallFace, reversibleSouthFace: true })
        faces.set(stone.firstgid + 322, { west: westRail })
        faces.set(stone.firstgid + 323, { east: eastRail })
    }
    const lowWalls = tilesets.find(({ source }) => source === 'tilesets/0x72Dungeon/low-walls.json')
    if (lowWalls) {
        faces.set(lowWalls.firstgid + 41, { north: wallFace })
        faces.set(lowWalls.firstgid + 16, {
            north: { ...northFace, x: 10, width: 6 },
            west: { ...westRail, x: 5 },
        })
        faces.set(lowWalls.firstgid + 19, {
            north: { ...northFace, width: 6 },
            east: { ...eastRail, x: 6 },
        })
    }
    const corners = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-wall-corners.json'
    )
    if (corners) {
        faces.set(corners.firstgid + 6, { east: eastRail })
        faces.set(corners.firstgid + 7, { west: westRail })
        faces.set(corners.firstgid + 8, {
            east: eastRail,
            north: { ...northFace, width: 11 },
        })
        faces.set(corners.firstgid + 9, {
            west: westRail,
            north: { ...northFace, x: 5, width: 11 },
        })
        faces.set(corners.firstgid + 10, {
            east: eastRail,
            north: { ...wallFace, width: 11 },
        })
        faces.set(corners.firstgid + 11, {
            west: westRail,
            north: { ...wallFace, x: 5, width: 11 },
        })
        faces.set(corners.firstgid + 12, {
            north: { ...wallFace, x: 5, width: 11 },
            west: westRail,
        })
        faces.set(corners.firstgid + 13, {
            north: { ...wallFace, width: 11 },
            east: eastRail,
        })
        for (const tile of [14, 15])
            faces.set(corners.firstgid + tile, { east: eastRail, west: westRail })
    }
    return faces
}

const northCap: DungeonWallTrim = {
    floorOffset: { x: 0, y: 2 },
    left: 0,
    top: 12,
    width: 16,
    height: 4,
}

export function readDungeonWallTrim(tilesets: readonly TiledTilesetRef[]) {
    const trim = new Map<number, DungeonWallTrim>()
    const stone = tilesets.find(({ source }) => source === 'tilesets/0x72Dungeon/dungeon.json')
    if (stone) trim.set(stone.firstgid + 2, northCap)
    const corners = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-wall-corners.json'
    )
    if (corners) {
        for (const [row, y] of [2, 1, -1].entries()) {
            for (const [side, x] of [1, -1].entries()) {
                trim.set(corners.firstgid + row * 2 + side, {
                    floorOffset: { x, y },
                    left: x > 0 ? 11 : 0,
                    top: y === 2 ? 12 : 0,
                    width: 5,
                    height: y === 2 ? 4 : 16,
                })
            }
        }
        trim.set(corners.firstgid + 6, northCap)
        trim.set(corners.firstgid + 7, northCap)
        trim.set(corners.firstgid + 15, northCap)
    }
    return trim
}
