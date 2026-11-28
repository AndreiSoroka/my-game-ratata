import { isHerbItemId, type ItemId } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { knowsHerbalism } from './herbalism'
import { availableItemQuantity } from './rewardReservations'

export function availableQuestDeliveryQuantity(
    actor: GameCharacter | undefined,
    itemId: ItemId
): number {
    if (
        actor === undefined ||
        (isHerbItemId(itemId) && !knowsHerbalism(actor))
    ) {
        return 0
    }
    return availableItemQuantity(actor.inventory, itemId)
}
