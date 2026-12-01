import type { Vector2, ViewportBounds, WorldObjectBounds } from '@my-game-ratata/contracts'
import { DUNGEON_MASONRY } from '@my-game-ratata/contracts'

import { blocksLight, columnFootprint, dungeonRayDistance, rayTolerance } from './dungeonLightRay'
import type { MapVisibility } from './mapVisibility'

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
    { piece: DUNGEON_MASONRY.west, x: -1, y: 0 },
    { piece: DUNGEON_MASONRY.east, x: 1, y: 0 },
    { piece: DUNGEON_MASONRY.horizontal, x: 0, y: -1 },
    { piece: DUNGEON_MASONRY.horizontal, x: 0, y: 1 },
] as const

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
            projectWallCell(map, point, radius, column, row, walls)
        }
    }
    return { floor, walls, raisedSurfaces: visibleRaisedSurfaces(map, point, radius, walls) }
}

function projectWallCell(
    map: MapVisibility,
    point: Vector2,
    radius: number,
    column: number,
    row: number,
    walls: Map<number, WallFace>
): void {
    const cell = row * map.width + column
    const firstFace = cell * wallDirections.length
    const flushPassage = map.dungeonMasonry?.passageTiles.get(cell) === 'facade'
    if (!flushPassage && !blocksLight(map, column, row)) return

    const { tileWidth: width, tileHeight: height } = map
    const bounds = { x: column * width, y: row * height, width, height }
    for (const [side, direction] of wallDirections.entries()) {
        if (flushPassage && direction.y !== 1) continue
        if (!wallEdgeExposed(map, column + direction.x, row + direction.y, direction.y !== 0))
            continue
        const art = wallFaceArt(map, cell, direction)
        if (!art) continue
        const face = visibleWallFace(map, point, radius, bounds, direction, art)
        if (face) walls.set(firstFace + side, face)
    }
}

function wallEdgeExposed(map: MapVisibility, x: number, y: number, horizontal: boolean): boolean {
    if (blocksLight(map, x, y)) return false
    const passage = map.dungeonMasonry?.passageTiles.get(y * map.width + x)
    // A flush stair has a facade in this cell, so it leaves no floor facing the rear wall.
    return passage === undefined || (passage === 'facade' && !horizontal)
}

function wallFaceArt(
    map: MapVisibility,
    cell: number,
    direction: (typeof wallDirections)[number]
): WorldObjectBounds | undefined {
    const { dungeonMasonry: masonry, tileWidth: width, tileHeight: height } = map
    const fullFace = { x: 0, y: 0, width, height }
    if (!masonry) return fullFace
    const mask = (masonry.walls[cell] ?? 0) - masonry.firstgid
    // Doors are solid at runtime and use their full footprint to anchor the arch.
    if (mask <= 0) return map.resourceBase?.[cell] ? undefined : fullFace
    if ((mask & direction.piece) === 0) return
    if (direction.x === 0) return fullFace
    return { x: direction.x < 0 ? 0 : width - 5, y: 0, width: 5, height }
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
        const firstFace = cell * wallDirections.length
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
    direction: Vector2,
    art = { x: 0, y: 0, width, height }
): WallFace | undefined {
    const vertical = direction.x !== 0
    const edgeX = direction.x > 0 ? x + width : x
    const edgeY = direction.y > 0 ? y + height : y
    if ((point.x - edgeX) * direction.x + (point.y - edgeY) * direction.y < 0) return

    // Sample the front edge at the native art resolution, including at grazing angles.
    const visible = Array.from({ length: vertical ? art.height : art.width }, (_, index) => {
        const along = index + 0.5 + (vertical ? art.y : art.x)
        const dx = (vertical ? edgeX : x + along) - point.x
        const dy = (vertical ? y + along : edgeY) - point.y
        return reachesWall(map, point, radius, dx, dy)
    })
    if (visible.some(Boolean)) {
        return { ...art, x: x + art.x, y: y + art.y, vertical, visible }
    }
}

function reachesWall(map: MapVisibility, point: Vector2, radius: number, dx: number, dy: number) {
    const distance = Math.hypot(dx, dy)
    if (distance > radius) return false
    if (distance === 0) return true
    const ray = { x: dx / distance, y: dy / distance }
    return dungeonRayDistance(map, point, ray, distance) >= distance - rayTolerance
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
