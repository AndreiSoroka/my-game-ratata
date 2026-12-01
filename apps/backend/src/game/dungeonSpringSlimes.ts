import {
    containerBounds,
    type Vector2,
    wallFixtureApproach,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { DungeonCollapseDefinition } from './dungeonCollapseData'
import { distance } from './math'
import type { NavigationService } from './navigation'
import {
    type CharacterRegistrationEnvironment,
    registerRoomCharacter,
} from './roomCharacterRegistration'
import { createSlimeAt } from './spawns'
import { travelZoneBounds } from './travelZone'
import type { LocationState, WorldLocations } from './worldLocations'
import type { WorldMaps } from './worldMaps'

const caveCapacity = 3
const outsideFixtureTiles = 3
const homeDistanceTiles = 6

/** A cave allocates at most three identities; each returns only to its own spring. */
export function registerDungeonSpringSlimes(
    world: WorldLocations,
    maps: WorldMaps | undefined,
    registration: CharacterRegistrationEnvironment
): void {
    if (maps === undefined) {
        return
    }
    const counts = registeredSpringCounts(registration.characters)
    const collapses = maps.dungeons.flatMap(({ id }) =>
        maps.collapseDefinitions(id)
    )
    for (const { id, dungeonId, floor } of maps.dungeons) {
        let count = counts.get(dungeonId) ?? 0
        if (count >= caveCapacity) {
            continue
        }
        const location = world.get(id)
        const { navigation } = location
        const springs = navigation.grid.dungeonSprings
        if (springs === undefined) {
            continue
        }
        const reserved = reservedSpawnCells(
            location,
            collapses,
            registration.characters
        )
        for (const { id: sourceId, bounds } of springs) {
            const position = springSlimePosition(
                navigation,
                wallFixtureApproach(bounds),
                reserved
            )
            if (position === undefined) {
                continue
            }
            const spawn = createSlimeAt(navigation, position, `_${sourceId}`, {
                dungeonSpringHome: { sourceId, dungeonId, floor },
                revivable: false,
            })
            if (registerRoomCharacter(spawn, registration, id)) {
                reserved.add(cellAt(navigation, position))
                count++
                if (count >= caveCapacity) {
                    break
                }
            }
        }
        counts.set(dungeonId, count)
    }
}

function registeredSpringCounts(
    characters: ReadonlyMap<string, GameCharacter>
): Map<string, number> {
    const counts = new Map<string, number>()
    for (const actor of characters.values()) {
        const home = actor.dungeonSpringHome
        if (home !== undefined) {
            counts.set(home.dungeonId, (counts.get(home.dungeonId) ?? 0) + 1)
        }
    }
    return counts
}

function reservedSpawnCells(
    { description, inventory, navigation }: LocationState,
    collapses: readonly DungeonCollapseDefinition[],
    characters: ReadonlyMap<string, GameCharacter>
): Set<number> {
    const { grid } = navigation
    const result = new Set<number>()
    if (grid.dungeonSpikesCell !== undefined) {
        result.add(grid.dungeonSpikesCell)
    }
    const reservePoint = (point: Vector2) =>
        result.add(cellAt(navigation, point))
    const bounds = inventory
        .snapshotChests(0)
        .map((chest) => chest.bounds ?? containerBounds(chest.position))
    for (const passage of grid.dungeonPassages ?? []) {
        bounds.push(travelZoneBounds(passage))
        reservePoint(passage.arrival)
    }
    for (const area of bounds) {
        for (const cell of navigation.cellsInBounds(area)) {
            result.add(cell)
        }
    }
    for (const collapse of collapses) {
        if (collapse.locationId === description.id) {
            result.add(collapse.cell)
        }
        if (collapse.destinationLocationId === description.id) {
            reservePoint(collapse.destination)
        }
    }
    for (const actor of characters.values()) {
        if (actor.locationId === description.id) {
            reservePoint(actor.position)
        }
    }
    return result
}

function springSlimePosition(
    navigation: NavigationService,
    approach: Vector2,
    reserved: ReadonlySet<number>
): Vector2 | undefined {
    const { tileWidth, tileHeight } = navigation.grid
    const origin = navigation.worldToTile(approach)
    const preferred = { x: approach.x, y: approach.y + 4 * tileHeight }
    const minDistance = outsideFixtureTiles * Math.min(tileWidth, tileHeight)
    const maxDistance = homeDistanceTiles * Math.max(tileWidth, tileHeight)
    const options: Vector2[] = []
    for (let dy = 0; dy <= homeDistanceTiles; dy++) {
        for (let dx = -homeDistanceTiles; dx <= homeDistanceTiles; dx++) {
            const tile = { x: origin.x + dx, y: origin.y + dy }
            const position = navigation.tileToWorld(tile)
            const fromBasin = distance(position, approach)
            if (
                fromBasin >= minDistance &&
                fromBasin <= maxDistance &&
                !navigation.isSolidTile(tile) &&
                !reserved.has(cellAt(navigation, position)) &&
                navigation.hasLineOfSight(approach, position)
            ) {
                options.push(position)
            }
        }
    }
    return options.sort(
        (a, b) => distance(a, preferred) - distance(b, preferred)
    )[0]
}

function cellAt(navigation: NavigationService, position: Vector2): number {
    const { x, y } = navigation.worldToTile(position)
    return y * navigation.grid.width + x
}
