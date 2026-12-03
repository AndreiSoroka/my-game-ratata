import type { WorldObjectBounds } from './environment'
import type { Vector2 } from './index'

export interface TileGridDimensions {
    width: number
    height: number
    tileWidth: number
    tileHeight: number
}

export interface TileGrid extends TileGridDimensions {
    solid: readonly boolean[]
}

export function tileInBounds(grid: TileGridDimensions, { x, y }: Vector2) {
    return x >= 0 && x < grid.width && y >= 0 && y < grid.height
}

export function isSolidTile(grid: TileGrid, tile: Vector2): boolean {
    return (
        !tileInBounds(grid, tile) ||
        grid.solid[tile.y * grid.width + tile.x] === true
    )
}

export function overlaps(a: WorldObjectBounds, b: WorldObjectBounds): boolean {
    return (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
    )
}

export function tileToWorld(grid: TileGridDimensions, { x, y }: Vector2) {
    return {
        x: (x + 0.5) * grid.tileWidth,
        y: (y + 0.5) * grid.tileHeight,
    }
}

export function worldToTile(grid: TileGridDimensions, { x, y }: Vector2) {
    return {
        x: Math.floor(x / grid.tileWidth),
        y: Math.floor(y / grid.tileHeight),
    }
}

export function cellsInBounds(
    grid: TileGridDimensions,
    bounds: WorldObjectBounds
): number[] {
    const cells: number[] = []
    const { tileWidth, tileHeight, width, height } = grid
    for (
        let y = Math.max(0, Math.floor(bounds.y / tileHeight));
        y <
        Math.min(height, Math.ceil((bounds.y + bounds.height) / tileHeight));
        y++
    ) {
        for (
            let x = Math.max(0, Math.floor(bounds.x / tileWidth));
            x <
            Math.min(width, Math.ceil((bounds.x + bounds.width) / tileWidth));
            x++
        ) {
            cells.push(y * width + x)
        }
    }
    return cells
}

export function walkableNeighbors(
    grid: TileGrid,
    { x, y }: Vector2
): Vector2[] {
    return [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
    ].filter((candidate) => !isSolidTile(grid, candidate))
}

/** Search square rings in top-to-bottom, left-to-right order. */
export function findWalkableTileNear(
    grid: TileGrid,
    preferred: Vector2,
    accepts: (tile: Vector2) => boolean = () => true
): Vector2 | undefined {
    const origin = {
        x: Math.floor(
            Math.min(grid.width - 0.5, Math.max(0.5, preferred.x + 0.5))
        ),
        y: Math.floor(
            Math.min(grid.height - 0.5, Math.max(0.5, preferred.y + 0.5))
        ),
    }
    const limit = Math.max(grid.width, grid.height)
    for (let radius = 0; radius < limit; radius++) {
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) {
                    continue
                }
                const tile = { x: origin.x + dx, y: origin.y + dy }
                if (!isSolidTile(grid, tile) && accepts(tile)) {
                    return tile
                }
            }
        }
    }
    return undefined
}
