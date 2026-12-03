import {
    resolveCombatWeapon,
    type Vector2,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'

import { type InventoryItemInstance, itemFitsSlot } from './inventory'
import { distance } from './math'
import type { NavigationService, TileCoordinate } from './navigation'
import { overlaps } from './resourcePlacement'
import type { LooseWorldItem } from './worldPickup'

const radius = 48
const requiredBones = 10
const skeletonCount = 2
const actorHalfSize = 8

type BoneAnchor = Pick<LooseWorldItem, 'id' | 'position'>
export type RaiseBoneSkeletons = (
    anchor: Readonly<BoneAnchor>,
    swords: readonly InventoryItemInstance[]
) => boolean

export function resolveBoneDrop(
    anchor: LooseWorldItem,
    items: Map<string, LooseWorldItem>,
    navigation: NavigationService,
    raise?: RaiseBoneSkeletons
): void {
    if (
        anchor.item.itemId !== 'bone' ||
        raise === undefined ||
        items.size < requiredBones
    ) {
        return
    }
    const nearby = [...items.values()]
        .filter(({ id }) => id !== anchor.id)
        .map((drop) => ({
            drop,
            distance: distance(anchor.position, drop.position),
        }))
        .filter(
            ({ drop: { item, position }, distance }) =>
                distance <= radius &&
                (item.itemId === 'bone' ||
                    (itemFitsSlot(item, 'weapon') &&
                        resolveCombatWeapon('skeleton', item).kind ===
                            'sword')) &&
                navigation.hasLineOfSight(anchor.position, position)
        )
        .sort((a, b) =>
            a.distance === b.distance
                ? a.drop.id.localeCompare(b.drop.id)
                : a.distance - b.distance
        )
        .map(({ drop }) => drop)
    const bones = nearby
        .filter(({ item }) => item.itemId === 'bone')
        .slice(0, requiredBones - 1)
    if (bones.length !== requiredBones - 1) {
        return
    }
    const swords = nearby
        .filter(({ item }) => item.itemId !== 'bone')
        .slice(0, skeletonCount)
    if (
        raise(
            anchor,
            swords.map(({ item }) => item)
        )
    ) {
        // Room registration and these removals complete in the same synchronous drop.
        for (const { id } of [anchor, ...bones, ...swords]) {
            items.delete(id)
        }
    }
}

interface SpawnCandidate {
    tile: TileCoordinate
    bounds: WorldObjectBounds
    distance: number
}

export function boneSkeletonSpawnBounds(point: Vector2): WorldObjectBounds {
    return {
        x: point.x - actorHalfSize,
        y: point.y - actorHalfSize,
        width: actorHalfSize * 2,
        height: actorHalfSize * 2,
    }
}

export function findBoneSkeletonSpawnTiles(
    navigation: NavigationService,
    origin: Vector2,
    occupants: readonly WorldObjectBounds[]
): readonly [TileCoordinate, TileCoordinate] | undefined {
    const originTile = navigation.worldToTile(origin)
    if (navigation.isSolidTile(originTile)) {
        return undefined
    }

    const { tileWidth, tileHeight } = navigation.grid
    const columns = Math.ceil(radius / tileWidth)
    const rows = Math.ceil(radius / tileHeight)
    const candidates: SpawnCandidate[] = []

    for (let y = originTile.y - rows; y <= originTile.y + rows; y++) {
        for (let x = originTile.x - columns; x <= originTile.x + columns; x++) {
            const tile = { x, y }
            const point = navigation.tileToWorld(tile)
            const fromOrigin = distance(origin, point)
            const bounds = boneSkeletonSpawnBounds(point)
            if (
                fromOrigin <= radius &&
                walkableFootprint(navigation, bounds) &&
                walkableFrom(navigation, origin, point) &&
                occupants.every((occupant) => !overlaps(bounds, occupant))
            ) {
                candidates.push({ tile, bounds, distance: fromOrigin })
            }
        }
    }

    candidates.sort((a, b) => {
        if (a.distance !== b.distance) {
            return a.distance - b.distance
        }
        return a.tile.y === b.tile.y ? a.tile.x - b.tile.x : a.tile.y - b.tile.y
    })
    for (const [index, first] of candidates.entries()) {
        const second = candidates
            .slice(index + 1)
            .find((candidate) => !overlaps(first.bounds, candidate.bounds))
        if (second !== undefined) {
            return [first.tile, second.tile]
        }
    }
    return undefined
}

function walkableFrom(
    navigation: NavigationService,
    origin: Vector2,
    point: Vector2
): boolean {
    if (!navigation.hasLineOfSight(origin, point)) {
        return false
    }
    const reached = navigation.moveWithCollision(origin, {
        x: point.x - origin.x,
        y: point.y - origin.y,
    })
    return distance(reached, point) < 0.01
}

function walkableFootprint(
    navigation: NavigationService,
    bounds: WorldObjectBounds
): boolean {
    const { worldWidth, worldHeight } = navigation.summary
    return (
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= worldWidth &&
        bounds.y + bounds.height <= worldHeight &&
        navigation
            .cellsInBounds(bounds)
            .every(
                (cell) =>
                    navigation.grid.solid[cell] !== true &&
                    navigation.grid.dungeonHazardCells?.has(cell) !== true
            )
    )
}
