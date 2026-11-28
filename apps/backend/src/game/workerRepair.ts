import {
    isItemBroken,
    type MarketClientMessage,
} from '@my-game-ratata/contracts'

import { repairSnapshot } from './adventureTrading'
import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import { recordWorkerActivity } from './workerActivityState'
import { executeWorkerAdventure } from './workerCommands'
import {
    approachCharacter,
    stop,
    type WorkerFieldRoute,
} from './workerNavigation'

/** Returns the next ordinary decision delay while maintenance owns the policy. */
export function repairWorker(
    actor: GameCharacter,
    room: GameRoom,
    now: number,
    requestId: () => string,
    route?: WorkerFieldRoute,
    perform = executeWorkerAdventure
): number | undefined {
    if (!Object.values(actor.equipment).some(isItemBroken)) {
        return undefined
    }
    const smith = room.getCharacter('npc_smith_1')
    const available = smith?.alive === true && !smith.tags.has('state.retired')
    recordWorkerActivity(
        actor,
        {
            reason: 'repair',
            text: available
                ? 'Иду к кузнецу ремонтировать сломанное снаряжение.'
                : 'Снаряжение сломано, а кузнец сейчас недоступен.',
            intent: 'repair',
        },
        now
    )
    if (!available) {
        stop(actor)
        return 500
    }
    if (route !== undefined && actor.locationId !== smith.locationId) {
        route.advance(actor, room, smith, 36, now)
        return 500
    }
    if (!approachCharacter(actor, room, smith, route !== undefined)) {
        return 500
    }
    const result = perform(
        actor,
        room,
        repairCommand(actor, smith.id, requestId()),
        now
    )
    return result.accepted ? 500 : 10_000
}

function repairCommand(
    actor: GameCharacter,
    smithId: string,
    requestId: string
): Extract<MarketClientMessage, { type: 'repair_items' }> {
    const quote = repairSnapshot(actor)
    const sponsored = quote.items.filter((item) => item.price === 0)
    const items = sponsored.length === 0 ? quote.items : sponsored
    return {
        type: 'repair_items',
        npcId: smithId,
        instanceIds: items.map((item) => item.instanceId),
        expectedTotal: sponsored.length === 0 ? quote.total : 0,
        requestId,
    }
}
