import type { Vector2, ViewportBounds, WorldObjectBounds } from '@my-game-ratata/contracts'

import type { MapVisibility } from './mapVisibility'

const rayTolerance = 1e-6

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

const lightRays = Array.from({ length: 256 }, (_, index) => {
    const angle = (index / 256) * Math.PI * 2
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    return {
        x: Math.abs(x) < rayTolerance ? 0 : x,
        y: Math.abs(y) < rayTolerance ? 0 : y,
    }
})

interface WallFace {
    x: number
    y: number
    width: number
    height: number
    vertical: boolean
    visible: boolean[]
}

export interface DungeonOcclusion {
    floor: Path2D
    walls: ReadonlyMap<number, WallFace>
    raisedSurfaces: ReadonlyMap<Path2D, number>
}

const wallDirections = [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
    { x: 0, y: 1 },
]

export function dungeonOcclusion(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    bounds: ViewportBounds = {
        left: point.x - radius,
        top: point.y - radius,
        right: point.x + radius,
        bottom: point.y + radius,
    }
): DungeonOcclusion {
    const floor = new Path2D()
    const walls = new Map<number, WallFace>()
    const { tileWidth, tileHeight } = map
    if (blocksLight(map, Math.floor(point.x / tileWidth), Math.floor(point.y / tileHeight)))
        return { floor, walls, raisedSurfaces: new Map() }

    lightRays.forEach((direction, index) => {
        const distance = dungeonRayDistance(map, point, direction, radius)
        const x = point.x + direction.x * distance
        const y = point.y + direction.y * distance
        if (index === 0) floor.moveTo(x, y)
        else floor.lineTo(x, y)
    })
    floor.closePath()

    const left = Math.max(0, Math.floor(bounds.left / tileWidth))
    const top = Math.max(0, Math.floor(bounds.top / tileHeight))
    const right = Math.min(map.width, Math.ceil(bounds.right / tileWidth))
    const bottom = Math.min(map.height, Math.ceil(bounds.bottom / tileHeight))
    for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
            const cell = row * map.width + column
            if (!blocksLight(map, column, row)) continue
            const firstFace = cell * (wallDirections.length + 1)
            const bounds = {
                x: column * tileWidth,
                y: row * tileHeight,
                width: tileWidth,
                height: tileHeight,
            }
            for (const [side, direction] of wallDirections.entries()) {
                if (blocksLight(map, column + direction.x, row + direction.y)) continue
                const face = visibleWallFace(map, point, radius, bounds, direction)
                if (face) walls.set(firstFace + side, face)
            }
            const trim = visibleWallTrim(map, point, radius, column, row)
            if (trim) walls.set(firstFace + wallDirections.length, trim)
        }
    }
    return { floor, walls, raisedSurfaces: visibleRaisedSurfaces(map, point, radius, walls) }
}

// Let tall sprites receive light from the visible face of their grounded footprint.
function visibleRaisedSurfaces(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    walls: ReadonlyMap<number, WallFace>
) {
    const raisedSurfaces = new Map<Path2D, number>()
    for (const { cells, silhouette } of map.dungeonRaisedSurfaces ?? []) {
        const footprint = columnFootprint(map, cells[0]!)
        const sides = footprint
            ? columnSurfaceSides(map, point, radius, footprint)
            : raisedSurfaceSides(cells, walls)
        if (sides !== 0) raisedSurfaces.set(silhouette, sides)
    }
    return raisedSurfaces
}

function columnSurfaceSides(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    footprint: WorldObjectBounds
) {
    let sides = 0
    for (const [side, direction] of wallDirections.entries()) {
        if (visibleWallFace(map, point, radius, footprint, direction)) sides |= 1 << side
    }
    return sides
}

function raisedSurfaceSides(cells: readonly number[], walls: ReadonlyMap<number, WallFace>) {
    let sides = 0
    for (const cell of cells) {
        const firstFace = cell * (wallDirections.length + 1)
        for (let side = 0; side < wallDirections.length; side++) {
            if (walls.has(firstFace + side)) sides |= 1 << side
        }
    }
    return sides
}

function visibleWallFace(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    { x, y, width, height }: WorldObjectBounds,
    direction: Vector2
): WallFace | undefined {
    const vertical = direction.x !== 0
    const edgeX = direction.x > 0 ? x + width : x
    const edgeY = direction.y > 0 ? y + height : y
    if ((point.x - edgeX) * direction.x + (point.y - edgeY) * direction.y < 0) return

    // Sample the front edge at the native art resolution, including at grazing angles.
    const visible = Array.from({ length: vertical ? height : width }, (_, index) => {
        const along = index + 0.5
        const dx = (vertical ? edgeX : x + along) - point.x
        const dy = (vertical ? y + along : edgeY) - point.y
        return reachesWall(map, point, radius, dx, dy)
    })
    if (visible.some(Boolean)) return { x, y, width, height, vertical, visible }
}

function visibleWallTrim(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    column: number,
    row: number
): WallFace | undefined {
    const trim = map.dungeonWallTrim
    const shape = trim?.tiles.get(trim.walls[row * map.width + column] ?? 0)
    if (!shape) return

    const { floorOffset, left, top, width, height } = shape
    const floorColumn = column + floorOffset.x
    const floorRow = row + floorOffset.y
    if (blocksLight(map, floorColumn, floorRow)) return

    // Project the visible near edge of the floor onto the decorative masonry above it.
    const floorX = floorColumn * map.tileWidth + (floorOffset.x < 0 ? map.tileWidth - width : 0)
    const floorY = floorRow * map.tileHeight + (floorOffset.y > 0 ? 0.5 : map.tileHeight - 0.5)
    const visible = Array.from({ length: width }, (_, index) =>
        reachesWall(map, point, radius, floorX + index + 0.5 - point.x, floorY - point.y)
    )
    if (!visible.some(Boolean)) return
    return {
        x: column * map.tileWidth + left,
        y: row * map.tileHeight + top,
        width,
        height,
        vertical: false,
        visible,
    }
}

function reachesWall(map: MapVisibility, point: Vector2, radius: number, dx: number, dy: number) {
    const distance = Math.hypot(dx, dy)
    if (distance > radius) return false
    if (distance === 0) return true
    const ray = { x: dx / distance, y: dy / distance }
    return dungeonRayDistance(map, point, ray, distance) >= distance - rayTolerance
}

export function visibleDungeonExit(map: MapVisibility, point: Vector2) {
    const facade = map.dungeonExitFacade
    if (!facade) return
    const bottom = facade.y + facade.height
    if (point.y < bottom - map.tileHeight) return

    // Test the threshold from the room and reveal the whole facade as one surface.
    const dy = bottom + 0.5 - point.y
    for (const x of [facade.x + 0.5, facade.x + facade.width / 2, facade.x + facade.width - 0.5]) {
        if (reachesWall(map, point, Infinity, x - point.x, dy)) return facade
    }
}

export function dungeonLightPath(
    occlusion: DungeonOcclusion,
    observer: DungeonOcclusion = occlusion
): Path2D {
    const path = new Path2D(occlusion.floor)
    addWallFaces(path, occlusion.walls, observer.walls)
    for (const [silhouette, sides] of occlusion.raisedSurfaces) {
        const seenSides = observer.raisedSurfaces.get(silhouette) ?? 0
        if ((sides & seenSides) !== 0) path.addPath(silhouette)
    }
    return path
}

function addWallFaces(
    path: Path2D,
    walls: ReadonlyMap<number, WallFace>,
    observerWalls: ReadonlyMap<number, WallFace>
): void {
    for (const [key, { x, y, width, height, vertical, visible }] of walls) {
        // A light on the other side of a one-tile wall illuminates a different face.
        const seen = observerWalls.get(key)?.visible
        if (!seen) continue
        let start = 0
        for (let index = 0; index <= visible.length; index++) {
            if (visible[index] && seen[index]) continue
            if (index > start) {
                if (vertical) path.rect(x, y + start, width, index - start)
                else path.rect(x + start, y, index - start, height)
            }
            start = index + 1
        }
    }
}

function blocksLight(map: MapVisibility, column: number, row: number): boolean {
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

function columnFootprint(map: MapVisibility, cell: number): WorldObjectBounds | undefined {
    return map.solid[cell] ? map.dungeonColumnFootprints?.get(cell) : undefined
}

function boundaryDistance(origin: number, direction: number, tile: number, size: number): number {
    if (direction === 0) return Infinity
    return ((direction > 0 ? tile + 1 : tile) * size - origin) / direction
}
