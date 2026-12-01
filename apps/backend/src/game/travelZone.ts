import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'

import { circleEntryFraction, distance } from './math'

export type TravelZone = { position: Vector2 } & (
    | { triggerBounds: WorldObjectBounds; triggerRadius?: never }
    | { triggerRadius: number; triggerBounds?: never }
)

export function isInsideTravelZone(point: Vector2, zone: TravelZone): boolean {
    const bounds = zone.triggerBounds
    return bounds === undefined
        ? distance(point, zone.position) <= zone.triggerRadius
        : point.x >= bounds.x &&
              point.x < bounds.x + bounds.width &&
              point.y >= bounds.y &&
              point.y < bounds.y + bounds.height
}

/** Entry during a movement segment, including a complete crossing in one step. */
export function travelZoneEntryFraction(
    from: Vector2,
    to: Vector2,
    zone: TravelZone
): number | undefined {
    const bounds = zone.triggerBounds
    if (bounds === undefined) {
        return circleEntryFraction(from, to, zone.position, zone.triggerRadius)
    }
    if (isInsideTravelZone(from, zone)) {
        return undefined
    }
    const x = axisInterval(from.x, to.x, bounds.x, bounds.x + bounds.width)
    const y = axisInterval(from.y, to.y, bounds.y, bounds.y + bounds.height)
    if (x === undefined || y === undefined) {
        return undefined
    }
    const entry = Math.max(0, x[0], y[0])
    const exit = Math.min(1, x[1], y[1])
    return entry < exit || (entry === 1 && isInsideTravelZone(to, zone))
        ? entry
        : undefined
}

function axisInterval(
    from: number,
    to: number,
    low: number,
    high: number
): [number, number] | undefined {
    if (from === to) {
        return from >= low && from < high ? [-Infinity, Infinity] : undefined
    }
    const start = (low - from) / (to - from)
    const end = (high - from) / (to - from)
    return [Math.min(start, end), Math.max(start, end)]
}

export function travelZoneBounds(zone: TravelZone): WorldObjectBounds {
    const { position, triggerRadius, triggerBounds } = zone
    return (
        triggerBounds ?? {
            x: position.x - triggerRadius,
            y: position.y - triggerRadius,
            width: triggerRadius * 2,
            height: triggerRadius * 2,
        }
    )
}

export function distanceToTravelZone(point: Vector2, zone: TravelZone): number {
    return zone.triggerBounds === undefined
        ? Math.max(0, distance(point, zone.position) - zone.triggerRadius)
        : distanceToBounds(point, zone.triggerBounds)
}

function distanceToBounds(
    point: Vector2,
    { x, y, width, height }: WorldObjectBounds
): number {
    return Math.hypot(
        Math.max(0, x - point.x, point.x - x - width),
        Math.max(0, y - point.y, point.y - y - height)
    )
}

export function travelZoneIntersectsBounds(
    zone: TravelZone,
    bounds: WorldObjectBounds
): boolean {
    const other = zone.triggerBounds
    return other === undefined
        ? distanceToBounds(zone.position, bounds) <= zone.triggerRadius
        : other.x < bounds.x + bounds.width &&
              bounds.x < other.x + other.width &&
              other.y < bounds.y + bounds.height &&
              bounds.y < other.y + other.height
}

export function travelZonesOverlap(a: TravelZone, b: TravelZone): boolean {
    if (a.triggerBounds !== undefined) {
        return travelZoneIntersectsBounds(b, a.triggerBounds)
    }
    if (b.triggerBounds !== undefined) {
        return travelZoneIntersectsBounds(a, b.triggerBounds)
    }
    return distance(a.position, b.position) <= a.triggerRadius + b.triggerRadius
}
