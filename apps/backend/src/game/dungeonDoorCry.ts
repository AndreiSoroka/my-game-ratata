import type { WorldSnapshot } from '@my-game-ratata/contracts'

import { seededRoll } from '../../../../scripts/generate-dungeons.mjs'
import type { GameCharacter } from './character'
import type { NavigationService } from './navigation'
import { isInsideTravelZone } from './travelZone'
import type { LocationState, WorldLocations } from './worldLocations'

export function selectDungeonCryDoor(
    navigation: NavigationService,
    seed: string,
    floor: number | undefined
) {
    if (floor !== 3) {
        return undefined
    }
    const doors = (navigation.grid.doors ?? [])
        .filter(({ initialState }) => initialState === 'closed')
        .map(({ id }) => id)
        .sort()
    return doors[
        seededRoll(`${seed}:${navigation.grid.id}:door-cry`)(doors.length)
    ]
}

export function dungeonDoorCryForObserver(
    world: WorldLocations,
    characters: Iterable<GameCharacter>,
    { cryDoorId, navigation, description }: LocationState,
    observer: GameCharacter | undefined
): Pick<WorldSnapshot, 'dungeonDoorCry'> {
    if (cryDoorId === undefined || !isCryListener(observer, description.id)) {
        return {}
    }
    for (const other of characters) {
        if (
            other !== observer &&
            other.alive &&
            isCaveCompany(other, world, description.dungeonId)
        ) {
            return {}
        }
    }

    return {
        dungeonDoorCry: cryAtDoor(navigation, cryDoorId, observer.position),
    }
}

function isCryListener(
    observer: GameCharacter | undefined,
    locationId: string
): observer is GameCharacter {
    return (
        observer?.locationId === locationId &&
        observer.controllerKind === 'network_player' &&
        observer.alive &&
        observer.connected &&
        !observer.tags.has('offline')
    )
}

function cryAtDoor(
    navigation: NavigationService,
    doorId: string,
    position: GameCharacter['position']
): NonNullable<WorldSnapshot['dungeonDoorCry']> {
    const door = navigation.door(doorId)
    if (door?.state !== 'closed' || door.hasOpened) {
        return {}
    }
    const { bounds } = door
    const approach = { ...bounds, y: bounds.y + bounds.height }
    const trigger =
        isInsideTravelZone(position, {
            position: approach,
            triggerBounds: approach,
        }) && !navigation.isSolidTile(navigation.worldToTile(position))
    return trigger ? { trigger: { doorId, approach } } : {}
}

function isCaveCompany(
    actor: GameCharacter,
    world: WorldLocations,
    dungeonId: string | undefined
): boolean {
    const companion = actor.soul.companion?.leaderId
    return (
        dungeonId !== undefined &&
        (actor.controllerKind === 'network_player' ||
            typeof companion === 'string') &&
        world.locations.get(actor.locationId)?.description.dungeonId ===
            dungeonId
    )
}
