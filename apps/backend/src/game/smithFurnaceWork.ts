import { interactionApproachPoints } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { findActorPath } from './doorNavigation'
import { visibleBuildingPoint } from './mapBuildings'
import type { GameRoom } from './room'
import { approach } from './workerNavigation'

export function advanceSmithFurnace(
    actor: GameCharacter,
    room: GameRoom,
    now: number
): 'unavailable' | 'approach' | 'started' {
    const furnace = room.adventureForWorkers().furnace
    const site = furnace.smithWorksite(actor)
    if (site === undefined) {
        return 'unavailable'
    }
    const navigation = room.navigationFor(actor)
    if (furnace.startSmith(actor, site, navigation, now)) {
        return 'started'
    }
    const { x, y, width, height } = site.bounds
    const center = { x: x + width / 2, y: y + height / 2 }
    if (actor.locationId !== site.locationId) {
        approach(actor, room, site.locationId, center)
        return 'approach'
    }
    if (actor.hasPath()) {
        return 'approach'
    }
    for (const point of interactionApproachPoints(
        actor.position,
        site.interactionAreas ?? [site.bounds],
        12
    )) {
        if (
            navigation.isSolidTile(navigation.worldToTile(point)) ||
            !visibleBuildingPoint(
                navigation.grid.buildings ?? [],
                point,
                center
            )
        ) {
            continue
        }
        const path = findActorPath(navigation, actor, point)
        if (path.length > 0) {
            actor.setPath(path)
            return 'approach'
        }
    }
    return 'unavailable'
}
