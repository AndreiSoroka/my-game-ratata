import type { Vector2 } from '@my-game-ratata/contracts'

import type { TiledTilesetRef } from './tiledMapAssets'

export interface DungeonWallTrim {
    floorOffset: Vector2
    left: number
    top: number
    width: number
    height: number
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
