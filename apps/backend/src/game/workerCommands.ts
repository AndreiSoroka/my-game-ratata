import type {
    AdventureClientMessage,
    AdventureResourceNode,
} from '@my-game-ratata/contracts'

import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import { recordWorkerResult } from './workerActivityState'

export const workerDecisionMs = 500

export function completedResourceWork(
    source: AdventureResourceNode['source'],
    result: AdventureActionResult
): boolean {
    return (
        result.accepted &&
        (source !== 'tree' ||
            result.events.some(
                (event) =>
                    event.kind === 'resource_gather' && event.itemId === 'wood'
            ))
    )
}

export function executeWorkerAdventure(
    actor: GameCharacter,
    room: GameRoom,
    message: AdventureClientMessage,
    now: number
) {
    const result = room.requestAdventure(actor, message, now)
    recordWorkerResult(actor, message.type, result, now)
    room.publishEvents(result.events)
    return result
}
