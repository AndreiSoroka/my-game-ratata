import {
    DEBUG_COMBAT_CAVE_ID,
    type Vector2,
    WORLD_DIRECTIONS,
    type WorldDirection,
    worldLocationNeighbor,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { cancelCharacterControl } from './characterControl'
import { sparkBlocksTravel } from './combatMovement'
import { available } from './crimeRules'
import { type DungeonPassage, regularDescentFor } from './dungeonMapData'
import { magicBlocksMovement } from './magicState'
import type { MovementLeg } from './movement'
import { cancelMovementMode } from './movementActions'
import type { NavigationService, TileCoordinate } from './navigation'
import {
    isInsideTravelZone,
    travelZoneEntryFraction,
    travelZoneIntersectsBounds,
} from './travelZone'

export type PassageMovement = Vector2 | readonly MovementLeg[]
export interface DungeonPassageCrossing {
    passage: DungeonPassage
    step: MovementLeg
    fraction: number
}

export function isInsideDungeonPassage(
    position: Vector2,
    passage: DungeonPassage
): boolean {
    return isInsideTravelZone(position, passage)
}

export function canUsePassage(character: GameCharacter, now: number): boolean {
    return (
        available(character) &&
        character.trainingTarget === undefined &&
        !(
            character.faction === 'monsters' &&
            character.spawnLocationId === DEBUG_COMBAT_CAVE_ID
        ) &&
        character.stunUntil <= now &&
        !character.isActionLocked(now) &&
        !sparkBlocksTravel(character) &&
        !character.combat.defensiveStance &&
        !magicBlocksMovement(character, now)
    )
}

export function stopForPassage(character: GameCharacter): void {
    cancelCharacterControl(character)
    character.setMoveInput({ x: 0, y: 0 })
    cancelMovementMode(character)
}

export function crossedDungeonPassage(
    navigation: NavigationService,
    movement: PassageMovement | undefined,
    after: Vector2,
    intent: Vector2
): DungeonPassage | undefined {
    return dungeonPassageCrossing(navigation, movement, after, intent)?.passage
}

export function dungeonPassageCrossing(
    navigation: NavigationService,
    movement: PassageMovement | undefined,
    after: Vector2,
    intent: Vector2
): DungeonPassageCrossing | undefined {
    const passages = navigation.grid.dungeonPassages
    if (
        movement === undefined ||
        passages === undefined ||
        passages.length === 0
    ) {
        return undefined
    }
    const hasIntent = intent.x !== 0 || intent.y !== 0
    if ('x' in movement) {
        return hasIntent
            ? firstCrossedPassage(
                  navigation,
                  passages,
                  { from: movement, to: after },
                  true
              )
            : undefined
    }
    for (const step of movement) {
        const passage = firstCrossedPassage(
            navigation,
            passages,
            step,
            hasIntent
        )
        if (passage !== undefined) {
            return passage
        }
    }
    return undefined
}

function firstCrossedPassage(
    navigation: NavigationService,
    passages: readonly DungeonPassage[],
    step: MovementLeg,
    includeCircles: boolean
): DungeonPassageCrossing | undefined {
    const { from, to } = step
    let first: DungeonPassage | undefined
    let earliest = Infinity
    for (const passage of passages) {
        if (!includeCircles && passage.triggerBounds === undefined) {
            continue
        }
        const entry = travelZoneEntryFraction(from, to, passage)
        if (
            entry !== undefined &&
            entry < earliest &&
            passageEntranceVisible(navigation, from, to, passage, entry)
        ) {
            first = passage
            earliest = entry
        }
    }
    return first === undefined
        ? undefined
        : { passage: first, step, fraction: earliest }
}

function passageEntranceVisible(
    navigation: NavigationService,
    before: Vector2,
    after: Vector2,
    passage: DungeonPassage,
    entry: number
): boolean {
    if (passage.triggerBounds === undefined) {
        return navigation.hasLineOfSight(before, passage.position)
    }
    // Test the crossing itself so a flank wall cannot occlude a different edge of the stairs.
    return navigation.hasLineOfSight(
        before,
        stairCrossingPoint({ from: before, to: after }, entry)
    )
}

export function stairCrossingPoint(
    { from, to }: MovementLeg,
    fraction: number
): Vector2 {
    const inside = Math.min(1, fraction + 1e-6)
    return {
        x: from.x + (to.x - from.x) * inside,
        y: from.y + (to.y - from.y) * inside,
    }
}

export function dungeonPassageApproach(
    position: Vector2,
    passage: DungeonPassage
): Vector2 {
    return isInsideDungeonPassage(position, passage)
        ? passage.arrival
        : passage.position
}

/** Avoid any unchosen trigger which overlaps the walking tile. */
export function outsideUnchosenPassages(
    navigation: NavigationService,
    tile: TileCoordinate,
    chosen?: DungeonPassage
): boolean {
    const { tileWidth, tileHeight } = navigation.grid
    const bounds = {
        x: tile.x * tileWidth,
        y: tile.y * tileHeight,
        width: tileWidth,
        height: tileHeight,
    }
    return (navigation.grid.dungeonPassages ?? []).every(
        (passage) =>
            passage === chosen || !travelZoneIntersectsBounds(passage, bounds)
    )
}

export function dungeonPassageTo(
    navigation: NavigationService,
    locationId: string
): DungeonPassage | undefined {
    return navigation.grid.dungeonPassages?.find(
        ({ destinationLocationId, alternate }) =>
            alternate !== true && destinationLocationId === locationId
    )
}

export function dungeonPassageDestination(
    passage: DungeonPassage,
    fromId: string,
    destination: NavigationService,
    source: NavigationService
): DungeonPassage | undefined {
    const reciprocalId = passage.alternate
        ? regularDescentFor(passage, source.grid.dungeonPassages ?? [])?.id
        : passage.id
    if (reciprocalId === undefined) {
        return undefined
    }
    return destination.grid.dungeonPassages?.find(
        (target) =>
            target.alternate !== true &&
            target.id === passage.destinationPassageId &&
            target.destinationPassageId === reciprocalId &&
            target.destinationLocationId === fromId &&
            target.direction !== passage.direction
    )
}

export function nextLocationToward(
    fromId: string,
    toId: string,
    passagesAt: (id: string) => readonly DungeonPassage[] | undefined,
    hasLocation: (id: string) => boolean = () => true
): string | undefined {
    if (fromId === toId || !hasLocation(fromId) || !hasLocation(toId)) {
        return undefined
    }
    const seen = new Set([fromId])
    const pending: Array<{ id: string; first?: string }> = [{ id: fromId }]
    for (const { id, first } of pending) {
        if (id === toId) {
            return first
        }
        for (const neighbor of neighboringLocations(id, passagesAt(id))) {
            if (!seen.has(neighbor) && hasLocation(neighbor)) {
                seen.add(neighbor)
                pending.push({ id: neighbor, first: first ?? neighbor })
            }
        }
    }
    return undefined
}

function neighboringLocations(
    id: string,
    passages: readonly DungeonPassage[] | undefined
): string[] {
    const neighbors = (passages ?? []).map(
        ({ destinationLocationId }) => destinationLocationId
    )
    for (const direction of Object.keys(WORLD_DIRECTIONS) as WorldDirection[]) {
        const neighbor = worldLocationNeighbor(id, direction)
        if (neighbor !== undefined) {
            neighbors.push(neighbor.id)
        }
    }
    return neighbors
}
