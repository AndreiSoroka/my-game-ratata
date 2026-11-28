import {
    type AdventureResourceNode,
    TREE_PLANT_ENERGY,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { effectiveWorkEnergy } from './effectiveParameters'
import { countInventoryItem } from './inventory'
import { distance } from './math'
import { occupied, resourceReachable } from './resourcePlacement'
import type { GameRoom } from './room'
import { executeWorkerAdventure } from './workerCommands'

export class WorkerGrovePlanting {
    private nextPlantAt = 0

    public advance(
        actor: GameCharacter,
        room: GameRoom,
        site: AdventureResourceNode | undefined,
        now: number
    ): boolean {
        if (
            site?.bounds === undefined ||
            site.locationId !== actor.locationId ||
            now < this.nextPlantAt ||
            countInventoryItem(actor.inventory, 'sapling') === 0 ||
            actor.energy < effectiveWorkEnergy(actor, TREE_PLANT_ENERGY)
        ) {
            return false
        }
        const navigation = room.navigationFor(actor)
        if (
            navigation.grid.plantable === undefined ||
            !resourceReachable(actor, site.bounds, navigation)
        ) {
            return false
        }
        const position = plantingPosition(actor, room)
        if (position === undefined) {
            this.nextPlantAt = now + 5_000
            return false
        }
        return executeWorkerAdventure(
            actor,
            room,
            { type: 'plant_tree', position },
            now
        ).accepted
    }
}

function plantingPosition(
    actor: GameCharacter,
    room: GameRoom
): Vector2 | undefined {
    const service = room.adventureForWorkers()
    const navigation = room.navigationFor(actor)
    const center = navigation.worldToTile(actor.position)
    const offsets = [0, 1, -1, 2, -2, 3, -3]
    const positions = offsets.flatMap((x) =>
        offsets.map((y) =>
            navigation.tileToWorld({ x: center.x + x, y: center.y + y })
        )
    )
    return positions
        .sort(
            (a, b) => distance(actor.position, a) - distance(actor.position, b)
        )
        .find((position) => {
            const check = service.previewPlant(actor, position, navigation)
            return (
                check.available &&
                resourceReachable(actor, check.bounds, navigation) &&
                !occupied(check.bounds, [actor], actor.locationId)
            )
        })
}
