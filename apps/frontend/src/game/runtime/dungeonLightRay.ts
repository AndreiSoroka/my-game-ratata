import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'

import type { MapVisibility } from './mapVisibility'

export const rayTolerance = 1e-6

/** Trace full walls and grounded column footprints, without skipping narrow diagonal corners. */
export function dungeonRayDistance(
    map: MapVisibility,
    origin: Vector2,
    direction: Vector2,
    limit: number
): number {
    let column = Math.floor(origin.x / map.tileWidth)
    let row = Math.floor(origin.y / map.tileHeight)
    const firstHit = lightBlockerDistance(map, origin, direction, column, row, 0)
    if (firstHit < limit) return firstHit

    const stepX = Math.sign(direction.x)
    const stepY = Math.sign(direction.y)
    const strideX = map.tileWidth / Math.abs(direction.x)
    const strideY = map.tileHeight / Math.abs(direction.y)
    let nextX = boundaryDistance(origin.x, direction.x, column, map.tileWidth)
    let nextY = boundaryDistance(origin.y, direction.y, row, map.tileHeight)

    while (Math.min(nextX, nextY) < limit) {
        const distance = Math.min(nextX, nextY)
        if (Math.abs(nextX - nextY) < rayTolerance) {
            if (blocksLight(map, column + stepX, row) || blocksLight(map, column, row + stepY))
                return distance
            column += stepX
            row += stepY
            nextX += strideX
            nextY += strideY
        } else if (nextX < nextY) {
            column += stepX
            nextX += strideX
        } else {
            row += stepY
            nextY += strideY
        }
        const hit = lightBlockerDistance(map, origin, direction, column, row, distance)
        if (hit < limit) return hit
    }
    return limit
}

function lightBlockerDistance(
    map: MapVisibility,
    origin: Vector2,
    direction: Vector2,
    column: number,
    row: number,
    entryDistance: number
): number {
    if (blocksLight(map, column, row)) return entryDistance
    const footprint = columnFootprint(map, row * map.width + column)
    if (!footprint) return Infinity
    const [left, right] = rayInterval(origin.x, direction.x, footprint.x, footprint.width)
    const [top, bottom] = rayInterval(origin.y, direction.y, footprint.y, footprint.height)
    const near = Math.max(left, top, entryDistance)
    return near <= Math.min(right, bottom) ? near : Infinity
}

function rayInterval(origin: number, direction: number, start: number, length: number) {
    if (direction === 0)
        return origin >= start && origin <= start + length
            ? ([-Infinity, Infinity] as const)
            : ([Infinity, -Infinity] as const)
    const first = (start - origin) / direction
    const last = first + length / direction
    return [Math.min(first, last), Math.max(first, last)] as const
}

export function blocksLight(map: MapVisibility, column: number, row: number): boolean {
    return (
        column < 0 ||
        row < 0 ||
        column >= map.width ||
        row >= map.height ||
        fullTileBlocksLight(map, row * map.width + column)
    )
}

function fullTileBlocksLight(map: MapVisibility, cell: number): boolean {
    return map.solid[cell] === true && !map.dungeonColumnFootprints?.has(cell)
}

export function columnFootprint(map: MapVisibility, cell: number): WorldObjectBounds | undefined {
    return map.solid[cell] ? map.dungeonColumnFootprints?.get(cell) : undefined
}

function boundaryDistance(origin: number, direction: number, tile: number, size: number): number {
    if (direction === 0) return Infinity
    return ((direction > 0 ? tile + 1 : tile) * size - origin) / direction
}
