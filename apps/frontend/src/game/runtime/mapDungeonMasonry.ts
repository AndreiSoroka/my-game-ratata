import { DUNGEON_MASONRY_SOURCE } from '@my-game-ratata/contracts'

import type { MapVisibility } from './mapVisibility'
import type { TiledTilesetRef } from './tiledMapAssets'

export interface DungeonMasonry {
    walls: readonly number[]
    firstgid: number
    passageTiles: ReadonlyMap<number, 'facade' | 'inner'>
}

export function setDungeonMasonry(
    visibility: MapVisibility,
    walls: readonly number[],
    tilesets: readonly TiledTilesetRef[],
    furnishings: readonly number[] = []
): void {
    const masonry = tilesets.find(({ source }) => source === DUNGEON_MASONRY_SOURCE)
    if (!masonry) return
    const surfaceExit = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-surface-exit.json'
    )?.firstgid
    const compactAscent = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-compact-ascent.json'
    )?.firstgid
    const passageTiles = new Map<number, 'facade' | 'inner'>()
    furnishings.forEach((gid, index) => {
        if (surfaceExit !== undefined && (gid === surfaceExit || gid === surfaceExit + 1)) {
            passageTiles.set(index, 'inner')
        } else if (
            gid === compactAscent ||
            (surfaceExit !== undefined && (gid === surfaceExit + 2 || gid === surfaceExit + 3))
        )
            passageTiles.set(index, 'facade')
    })
    visibility.dungeonMasonry = { walls, firstgid: masonry.firstgid, passageTiles }
}
