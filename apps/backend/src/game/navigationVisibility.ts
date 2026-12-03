import type { Vector2 } from '@my-game-ratata/contracts'

import {
    isSolidTile,
    tileInBounds,
} from '../../../../contracts/src/mapTilePlacement'
import type { MapGrid, TileCoordinate } from './navigation'
import type { NavigationDoors } from './navigationDoors'

export {
    cellsInBounds,
    isSolidTile,
} from '../../../../contracts/src/mapTilePlacement'

export function visibleLineFraction(
    grid: MapGrid,
    from: Vector2,
    to: Vector2,
    transparent?: (tile: TileCoordinate) => boolean
): number {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8))
    for (let index = 1; index <= steps; index++) {
        const ratio = index / steps
        const tile = {
            x: Math.floor((from.x + dx * ratio) / grid.tileWidth),
            y: Math.floor((from.y + dy * ratio) / grid.tileHeight),
        }
        if (isSolidTile(grid, tile) && transparent?.(tile) !== true) {
            return (index - 1) / steps
        }
    }
    return 1
}

export function passesSpeech(
    grid: MapGrid,
    tile: TileCoordinate,
    obstacles: ReadonlySet<number>,
    doors: NavigationDoors
): boolean {
    if (!tileInBounds(grid, tile)) {
        return false
    }
    const index = tile.y * grid.width + tile.x
    const door = doors.at(tile)
    return (
        grid.speechTransparent?.has(index) === true &&
        !obstacles.has(index) &&
        (door === undefined || door.state === 'open')
    )
}
