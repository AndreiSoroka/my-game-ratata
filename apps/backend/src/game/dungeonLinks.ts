import type { WorldLocation } from '@my-game-ratata/contracts'

import type { DungeonPassage } from './dungeonMapData'
import type { NavigationService } from './navigation'
import { travelZonesOverlap } from './travelZone'
import {
    dungeonPassageDestination,
    isInsideDungeonPassage,
} from './worldPassages'

interface DungeonLinkLocation {
    description: WorldLocation
    navigation: NavigationService
}

export function validateDungeonLinks(
    locations: ReadonlyMap<string, DungeonLinkLocation>
): void {
    for (const [id, location] of locations) {
        const { navigation, description } = location
        const passages = navigation.grid.dungeonPassages ?? []
        validateFloor(description, passages)
        for (const passage of passages) {
            const target = locations.get(passage.destinationLocationId)
            if (
                target === undefined ||
                !validDirection(description, target.description, passage) ||
                dungeonPassageDestination(passage, id, target.navigation) ===
                    undefined ||
                !validPlacement(navigation, passage, passages)
            ) {
                throw new Error(
                    `Invalid dungeon link from ${id} through ${passage.id}`
                )
            }
        }
    }
}

function validateFloor(
    location: WorldLocation,
    passages: readonly DungeonPassage[]
): void {
    const regular = passages.filter(({ alternate }) => alternate !== true)
    const extra = passages.filter(({ alternate }) => alternate === true)
    if (location.biome !== 'dungeon') {
        if (extra.length > 0) {
            throw new Error(`Invalid dungeon floor ${location.id}`)
        }
        return
    }
    const { floor, floorCount } = location
    if (
        !validFloorNumber(floor, floorCount) ||
        !regular.some(({ direction }) => direction === 'up') ||
        regular.length !== (floor === floorCount ? 1 : 2) ||
        extra.some(({ direction }) =>
            direction === 'up' ? floor === 1 : floor === floorCount
        )
    ) {
        throw new Error(`Invalid dungeon floor ${location.id}`)
    }
}

function validFloorNumber(
    floor: number | undefined,
    floorCount: number | undefined
): boolean {
    return (
        floor !== undefined &&
        floorCount !== undefined &&
        Number.isInteger(floor) &&
        Number.isInteger(floorCount) &&
        floor >= 1 &&
        floor <= floorCount &&
        floorCount <= 5
    )
}

function validDirection(
    from: WorldLocation,
    to: WorldLocation,
    { direction, skipsFloor }: DungeonPassage
): boolean {
    if (from.biome !== 'dungeon') {
        return (
            direction === 'down' &&
            to.floor === 1 &&
            to.surfaceLocationId === from.id
        )
    }
    if (direction === 'up' && from.floor === 1) {
        return skipsFloor === undefined && to.id === from.surfaceLocationId
    }
    const step = skipsFloor === true ? 2 : 1
    return (
        from.floor !== undefined &&
        to.floor === from.floor + (direction === 'up' ? -step : step) &&
        sameDungeon(from, to)
    )
}

function sameDungeon(from: WorldLocation, to: WorldLocation): boolean {
    return (
        from.dungeonId === to.dungeonId &&
        from.floorCount === to.floorCount &&
        from.surfaceLocationId === to.surfaceLocationId
    )
}

function validPlacement(
    navigation: NavigationService,
    passage: DungeonPassage,
    passages: readonly DungeonPassage[]
): boolean {
    return (
        !passages.some(
            (other) =>
                isInsideDungeonPassage(passage.arrival, other) ||
                (other !== passage && travelZonesOverlap(passage, other))
        ) &&
        !navigation.isSolidTile(navigation.worldToTile(passage.position)) &&
        stairTilesAreWalkable(navigation, passage) &&
        !navigation.isSolidTile(navigation.worldToTile(passage.arrival)) &&
        navigation.findPathWorld(passage.arrival, passage.position).length > 0
    )
}

function stairTilesAreWalkable(
    navigation: NavigationService,
    passage: DungeonPassage
): boolean {
    const bounds = passage.triggerBounds
    const { width } = navigation.grid
    return (
        bounds === undefined ||
        navigation.cellsInBounds(bounds).every((cell) => {
            const tile = { x: cell % width, y: Math.floor(cell / width) }
            return !navigation.isSolidTile(tile)
        })
    )
}
