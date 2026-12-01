import type { GameEventPayload } from '@my-game-ratata/contracts'

import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import { addInventoryItem, createItemInstance, equipDirect } from './inventory'
import { setAuthoredNotice, setNotice } from './notices'
import { withWorldSound } from './worldSound'

export function takeWallTorch(
    actor: GameCharacter,
    state: PlayerAdventure,
    torchId: string,
    takenTorches: Set<string>
): GameEventPayload[] {
    if (takenTorches.has(torchId)) {
        setAuthoredNotice(state, 'world.wallTorchTaken')
        return []
    }
    const torch = createItemInstance('torch')
    const received =
        actor.equipment.light === undefined
            ? equipDirect(actor.equipment, torch)
            : addInventoryItem(actor.inventory, torch)
    if (!received) {
        setAuthoredNotice(state, 'trade.bagFull')
        return []
    }
    takenTorches.add(torchId)
    setNotice(state, null)
    return [
        withWorldSound(
            { kind: 'item_pickup', actorId: actor.id, itemId: 'torch' },
            'pickup',
            actor.locationId,
            actor.position,
            { sourceActorId: actor.id }
        ),
    ]
}
