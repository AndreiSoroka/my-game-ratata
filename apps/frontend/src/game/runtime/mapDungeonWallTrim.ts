import type { Vector2, WorldDirection, WorldObjectBounds } from '@my-game-ratata/contracts'

import type { MapVisibility } from './mapVisibility'
import type { TiledTilesetRef } from './tiledMapAssets'

export interface DungeonWallTrim {
    floorOffset: Vector2
    left: number
    top: number
    width: number
    height: number
}

export type DungeonWallFaces = Readonly<Partial<Record<WorldDirection, WorldObjectBounds>>>

export function setDungeonWallArt(
    visibility: MapVisibility,
    walls: readonly number[],
    furnishings: readonly number[] | undefined,
    tilesets: readonly TiledTilesetRef[]
): void {
    visibility.dungeonWallTrim = {
        walls,
        tiles: readDungeonWallTrim(tilesets),
        faces: readDungeonWallFaces(tilesets),
    }
    const exitAtlas = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-surface-exit.json'
    )
    const exit = exitAtlas ? (furnishings?.indexOf(exitAtlas.firstgid) ?? -1) : -1
    if (exit < 0) return
    const { width, tileWidth, tileHeight } = visibility
    visibility.dungeonExitFacade = {
        x: (exit % width) * tileWidth,
        y: Math.floor(exit / width) * tileHeight + 12,
        width: 32,
        height: 20,
    }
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
        for (const tile of [33, 34, 35]) faces.set(stone.firstgid + tile, { south: wallFace })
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
    }
    return trim
}
