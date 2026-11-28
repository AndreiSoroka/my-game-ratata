import { createHash } from 'node:crypto'

import {
    type AdventureResourceNode,
    CENTER_LOCATION_ID,
    type HerbKind,
    type Vector2,
} from '@my-game-ratata/contracts'

import { distance } from './math'
import type { NavigationService, TileCoordinate } from './navigation'

export function placeHerbPlants(
    locationId: string,
    navigation: NavigationService,
    seed: string,
    fiberPosition: Vector2
): AdventureResourceNode[] {
    const city = locationId === CENTER_LOCATION_ID
    const count = city ? 9 : 8
    const categories = herbCategories(count, city, seed, locationId)
    const positions = herbPositions(navigation, fiberPosition, city)
    const nodes: AdventureResourceNode[] = []
    for (const [index, position] of positions.entries()) {
        const herbKind = categories[nodes.length]
        if (herbKind === undefined) {
            break
        }
        // Prefer well-scattered points within the same walkable area.
        if (nodes.some((node) => distance(node.position, position) < 48)) {
            continue
        }
        const id = plantHash(seed, locationId, 'identity', index)
        nodes.push({
            id: `plant:${id}`,
            kind: 'herbs',
            herbKind,
            locationId,
            position,
            phase: 'ready',
            remaining: 1,
        })
    }
    if (nodes.length !== count) {
        throw new Error(
            `Insufficient reachable outdoor herb sites in ${locationId}`
        )
    }
    return nodes
}

function herbCategories(
    count: number,
    city: boolean,
    seed: string,
    locationId: string
): HerbKind[] {
    const offset =
        Number.parseInt(
            plantHash(seed, locationId, 'offset', 0).slice(0, 8),
            16
        ) /
        2 ** 32
    // One weighted draw per stratum preserves the regional odds without
    // stranding a starter location with only one or two of the easy samples.
    return Array.from({ length: count }, (_, index) => ({
        kind: herbKindForRoll((index + offset) / count, city),
        order: plantHash(seed, locationId, 'category-order', index),
    }))
        .sort((left, right) => left.order.localeCompare(right.order))
        .map(({ kind }) => kind)
}

export function herbKindForRoll(roll: number, city: boolean): HerbKind {
    const point = roll * (city ? 80 : 100)
    if (point < 50) {
        return 'common'
    }
    if (point < 70) {
        return 'healing'
    }
    return !city && point < 90 ? 'poisonous' : 'magical'
}

function herbPositions(
    navigation: NavigationService,
    fiberPosition: Vector2,
    city: boolean
): Vector2[] {
    const { grid } = navigation
    const anchors = grid.cityAnchors
    const origin = anchors?.['resource.herbs'] ?? { x: 664, y: 712 }
    const start = navigation.findWalkableTileNear(
        navigation.worldToTile(origin)
    )
    if (start === undefined) {
        return []
    }
    const excluded = new Set(
        (grid.buildings ?? []).flatMap(({ bounds }) =>
            navigation.cellsInBounds(bounds)
        )
    )
    for (const anchor of Object.values(anchors ?? {})) {
        const { x, y } = navigation.worldToTile(anchor)
        excluded.add(y * grid.width + x)
    }
    const radius = city ? 400 : Infinity
    const suitable = reachableTiles(navigation, start)
        .filter(
            ({ x, y }) =>
                x >= 2 &&
                y >= 2 &&
                x < grid.width - 2 &&
                y < grid.height - 2 &&
                !excluded.has(y * grid.width + x)
        )
        .map((tile) => navigation.tileToWorld(tile))
        .filter((position) => {
            const separation = distance(position, origin)
            return (
                separation >= 64 &&
                separation <= radius &&
                distance(position, fiberPosition) >= 48 &&
                navigation.surfaceAt(position) === 'grass'
            )
        })
    // Visiting a fixed stride through the connected candidate list covers
    // different distances and directions without putting every herb near spawn.
    const stride = Math.max(1, Math.floor(suitable.length / 32))
    return [...suitable.filter((_, index) => index % stride === 0), ...suitable]
}

function reachableTiles(
    navigation: NavigationService,
    start: TileCoordinate
): TileCoordinate[] {
    const { width } = navigation.grid
    const queue = [start]
    const visited = new Set([start.y * width + start.x])
    // Appending to this queue extends the breadth-first traversal.
    for (const tile of queue) {
        for (const neighbor of navigation.walkableNeighbors(tile)) {
            const key = neighbor.y * width + neighbor.x
            if (!visited.has(key)) {
                visited.add(key)
                queue.push(neighbor)
            }
        }
    }
    return queue
}

function plantHash(
    seed: string,
    locationId: string,
    purpose: string,
    index: number
): string {
    return createHash('sha256')
        .update(JSON.stringify([seed, locationId, purpose, index]))
        .digest('hex')
        .slice(0, 20)
}
