import { type GameEventPayload, isStorageKind } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { chestNotice, transferToChest } from './chestInteraction'
import { resetMartyrStreak } from './martyr'
import { parkCart } from './worldCart'
import type { WorldChest } from './worldChest'

export function stashChestItem(
    actor: GameCharacter,
    chest: WorldChest,
    instanceId: string,
    quantity?: number
): GameEventPayload[] {
    if (chest.kind === 'corpse') {
        return chestNotice(actor.id, 'container.cannotStoreCorpse')
    }
    const item = transferToChest(actor, chest, instanceId, quantity)
    if (item === 'wrong_item') {
        return chestNotice(actor.id, 'container.storageItemNotAllowed')
    }
    if (item === undefined || item === 'full') {
        return chestNotice(
            actor.id,
            item === 'full'
                ? chest.kind === 'cart'
                    ? 'container.cartFull'
                    : isStorageKind(chest.kind)
                      ? 'container.storageFull'
                      : 'container.chestFull'
                : 'container.itemGone'
        )
    }
    parkCart(actor)
    resetMartyrStreak(actor)
    return [
        {
            actorId: actor.id,
            chestId: chest.id,
            itemId: item.itemId,
            audienceIds: [actor.id],
            kind: 'item_stash',
        },
    ]
}
